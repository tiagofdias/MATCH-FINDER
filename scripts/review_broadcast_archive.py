"""Apply broadcast policy to the last snapshot; optionally retry failed fixture checks.

An older export supplies fixture URLs only. Its broadcasters are never copied.
"""
import argparse
import asyncio
from collections import Counter
from datetime import datetime, timezone, timedelta
import json
from pathlib import Path
import sys
import httpx

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))
from app.accounts import connect
from app.broadcast_policy import review_claims
from app.kickoff import extract_fixture_details, kickoff_on_url_date
from app.models import Match
from app.normalizer import clean_team_name_for_matching, parse_teams_from_title, normalize_channel_name
from app.schedule_store import publish
from app.scrapers.zerozero import HEADERS


def rows(data):
    return [row for group in data.get('groups', []) for row in group['matches']]


def instant(value):
    result = datetime.fromisoformat(value)
    return result.astimezone(timezone.utc).replace(tzinfo=None) if result.tzinfo else result


def compatible(row, claim):
    teams = parse_teams_from_title(claim['programme'])
    return (teams and sorted(map(clean_team_name_for_matching, teams)) == sorted(map(clean_team_name_for_matching, [row['home_team'], row['away_team']]))
            and abs((instant(row['kickoff_time']) - instant(claim['broadcast_start'])).total_seconds()) <= 90 * 60)


async def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('--retry-from', type=Path)
    args = parser.parse_args()
    archive = ROOT / 'frontend/public/matches.json'
    data = json.loads(archive.read_text(encoding='utf-8'))
    current = rows(data)
    with connect() as db:
        claims = [json.loads(row[0]) for row in db.execute('SELECT evidence FROM broadcast_claims WHERE snapshot_id=(SELECT MAX(id) FROM schedule_snapshots)')]
    if args.retry_from:
        previous = rows(json.loads(args.retry_from.read_text(encoding='utf-8')))
        known = {row['kickoff_source_url'] for row in current}
        now = datetime.now(timezone.utc).replace(tzinfo=None)
        candidates = [row for row in previous if row.get('kickoff_source_url') not in known
                      and now - timedelta(hours=3) <= instant(row['kickoff_time']) <= now + timedelta(days=30)
                      and any(claim['source']=='zerozero' and claim['status']=='unmatched_fixture' and compatible(row, claim) for claim in claims)]
        semaphore = asyncio.Semaphore(4)
        async with httpx.AsyncClient(timeout=15, follow_redirects=True, headers=HEADERS) as client:
            async def retry(row):
                async with semaphore:
                    try:
                        response = await client.get(row['kickoff_source_url'])
                        response.raise_for_status()
                        details = extract_fixture_details(response.text, row['home_team'], row['away_team'])
                        if not details or not details['classification_verified']:
                            return
                        # The page's date and organizer are scrambled per request; keep the row's competition.
                        kickoff = kickoff_on_url_date(details.get('local_kickoff'), row['kickoff_source_url'])
                        if kickoff is None:
                            return
                        fresh = {**row, 'kickoff_time': kickoff.isoformat(), 'sport': details['sport'], 'gender': details['gender'],
                                 'kickoff_verified': True, 'classification_verified': True, 'channels': [], 'broadcast_evidence': [],
                                 'broadcast_urls': {}, 'broadcast_start_times': {}, 'stream_url': None}
                        for claim in claims:
                            if claim['source']=='zerozero' and claim['status']=='unmatched_fixture' and compatible(fresh, claim):
                                claim.update(status='accepted', fixture_id=fresh['id'], fixture_source=fresh['kickoff_source_url'],
                                             sport=fresh['sport'], gender=fresh['gender'], competition=fresh['competition'])
                                fresh['channels'].append(normalize_channel_name(claim['channel']))
                        if fresh['channels']:
                            current.append(fresh)
                    except (httpx.HTTPError, ValueError) as error:
                        print('Fixture remains withheld:', row['kickoff_source_url'], type(error).__name__)
            await asyncio.gather(*(retry(row) for row in candidates))
    matches = []
    for row in current:
        match = Match(**{key: value for key, value in row.items() if key not in ('id','broadcast_evidence','kickoff_time')}, kickoff_time=instant(row['kickoff_time']))
        match.id = row['id']
        matches.append(match)
    accepted = review_claims(matches, claims)
    published = []
    for match in matches:
        channels = accepted.get(match.id, set())
        match.set_channels([channel for channel in match.channels if channel in channels])
        match.broadcast_urls = {channel: url for channel, url in match.broadcast_urls.items() if channel in channels}
        match.broadcast_start_times = {channel: value for channel, value in match.broadcast_start_times.items() if channel in channels}
        if match.stream_url not in match.broadcast_urls.values():
            match.stream_url = None
        match.broadcast_evidence = [claim for claim in claims if claim.get('fixture_id')==match.id and claim['status']=='accepted']
        if match.channels:
            published.append(match)
    if not published:
        raise RuntimeError('No publishable fixtures; archive kept')
    publish(published, claims)
    groups = {}
    for match in published:
        item = match.to_dict()
        groups.setdefault(item['kickoff_time'][:10], []).append(item)
    data.update(total=len(published), last_update=datetime.now(timezone.utc).isoformat(),
                groups=[{'date':day,'matches':sorted(items,key=lambda item:item['kickoff_time'])} for day,items in sorted(groups.items())])
    pending = archive.with_suffix('.json.pending')
    pending.write_text(json.dumps(data, ensure_ascii=False, indent=2), encoding='utf-8')
    pending.replace(archive)
    print(json.dumps({'published':len(published),'claims':dict(Counter(claim['status'] for claim in claims))}))


if __name__ == '__main__':
    asyncio.run(main())
