"""Recheck existing sport/gender labels against each linked fixture's metadata."""
import asyncio
import argparse
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / 'backend'))
import httpx
from app.kickoff import extract_fixture_details, kickoff_on_url_date
from scrape_and_export import deduplicate_matches, group_by_date


async def main():
    path = ROOT / 'frontend/public/matches.json'
    data = json.loads(path.read_text(encoding='utf8'))
    original = [m for g in data['groups'] for m in g['matches']]
    parser = argparse.ArgumentParser()
    parser.add_argument('--retry-from', type=Path, help='Retry previously excluded fixtures from an earlier export')
    args = parser.parse_args()
    preserved = []
    if args.retry_from:
        preserved = [m for m in original if m.get('classification_verified')]
        known = {m.get('kickoff_source_url') for m in preserved}
        snapshot = json.loads(args.retry_from.read_text(encoding='utf8'))
        original = [m for g in snapshot['groups'] for m in g['matches'] if m.get('kickoff_source_url') not in known]
    semaphore = asyncio.Semaphore(8)
    results, changes = list(preserved), []
    async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
        async def verify(match):
            async with semaphore:
                try:
                    url = match.get('kickoff_source_url')
                    if not url:
                        return
                    response = await client.get(url, headers={'User-Agent': 'Mozilla/5.0'})
                    response.raise_for_status()
                    details = extract_fixture_details(response.text, match['home_team'], match['away_team'])
                    if not details or not details['classification_verified']:
                        return
                    # The page's date is scrambled per request; rebuild it from the URL.
                    kickoff = kickoff_on_url_date(details.get('local_kickoff'), url)
                    if kickoff is None:
                        return
                    details['kickoff'] = kickoff
                    if (match['sport'], match['gender']) != (details['sport'], details['gender']):
                        changes.append({'match': f"{match['home_team']} x {match['away_team']}",
                            'before': [match['sport'], match['gender']], 'after': [details['sport'], details['gender']]})
                    match.update(sport=details['sport'], gender=details['gender'], classification_verified=True,
                        kickoff_time=details['kickoff'].isoformat(), kickoff_verified=True)
                    results.append(match)
                except (httpx.HTTPError, ValueError):
                    return
        await asyncio.gather(*(verify(m) for m in original))
    results = deduplicate_matches(results)
    data.update(groups=group_by_date(results), total=len(results))
    path.write_text(json.dumps(data, ensure_ascii=False, indent=2) + '\n', encoding='utf8')
    print(json.dumps({'verified': len(results), 'excluded_unconfirmed': len(original) + len(preserved) - len(results),
                      'corrections': changes}, ensure_ascii=True, indent=2))


if __name__ == '__main__':
    asyncio.run(main())
