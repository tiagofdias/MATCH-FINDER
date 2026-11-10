"""Remove cached channel claims contradicted by explicit studio programme listings."""
import asyncio
import json
import sys
from datetime import datetime, timezone
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))

from app.filtering import is_studio_coverage, should_include
from app.normalizer import clean_team_name_for_matching, normalize_channel_name, parse_teams_from_title
from app.scrapers.xmltv import XMLTVScraper


def remove_studio_claims(data, events):
    rejected = set()
    accepted = set()
    for event in events:
        studio = is_studio_coverage(event.title, event.competition, event.extra)
        if not studio and not should_include(event.title, event.competition, event.extra):
            continue
        teams = next((pair for text in (event.title, event.extra.get('sub_title'),
                     event.extra.get('description')) if text
                     for pair in [parse_teams_from_title(text)] if pair), None)
        if not teams:
            continue
        pair = tuple(sorted(map(clean_team_name_for_matching, teams)))
        dt = event.start_time.replace(tzinfo=timezone.utc) if event.start_time.tzinfo is None else event.start_time
        key = (pair, dt.astimezone(timezone.utc).date(), normalize_channel_name(event.channel))
        (rejected if studio else accepted).add(key)

    # The actual broadcaster may also schedule its own pre/post-match studio.
    # Keep it when a separate accepted match programme corroborates the claim.
    rejected.difference_update(accepted)

    changes = []
    for group in data['groups']:
        kept = []
        for match in group['matches']:
            pair = tuple(sorted(map(clean_team_name_for_matching, (match['home_team'], match['away_team']))))
            date = datetime.fromisoformat(match['kickoff_time']).astimezone(timezone.utc).date()
            bad = [ch for ch in match['channels'] if (pair, date, normalize_channel_name(ch)) in rejected]
            if bad:
                changes.append({'fixture': f"{match['home_team']} x {match['away_team']}",
                                'date': str(date), 'removed': bad})
                match['channels'] = [ch for ch in match['channels'] if ch not in bad]
                for key in ('broadcast_urls', 'broadcast_start_times'):
                    match[key] = {ch: value for ch, value in match.get(key, {}).items() if ch not in bad}
                if match.get('stream_url') and match['stream_url'] not in match.get('broadcast_urls', {}).values():
                    match['stream_url'] = None
            if match['channels']:
                kept.append(match)
        group['matches'] = kept
    data['groups'] = [g for g in data['groups'] if g['matches']]
    data['total'] = sum(len(g['matches']) for g in data['groups'])
    return changes


async def main():
    path = ROOT / 'frontend/public/matches.json'
    data = json.loads(path.read_text(encoding='utf8'))
    changes = remove_studio_claims(data, await XMLTVScraper().fetch_schedule())
    if changes:
        path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    print(json.dumps(changes, ensure_ascii=True, indent=2))


if __name__ == '__main__':
    asyncio.run(main())
