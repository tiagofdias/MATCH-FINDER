"""Add the football games DAZN's guide opens without a plan to data/free_offers.json.

DAZN refuses GitHub's servers, so the site's own refresh cannot read that guide. Run this from
a place where it opens, then review the change like any other:

    python backend/find_dazn_offers.py

Prints the games added, or says there are none. Fails if the guide could not be read.
"""
import asyncio
import json
import re
import sys
from datetime import datetime, timedelta, timezone

from app import free_offers
from app.scrapers.dazn import DAZNScraper


def new_offers(listings, confirmed, now):
    """The free football games still to come that `confirmed` lacks, one offer per competition."""
    known = [(offer, game) for offer in confirmed for game in offer['games']]

    def listed(offer, game):
        return any(offer['gender'] == other['gender'] and abs(game['start'] - g['start']) <= free_offers.SAME_GAME
                   and free_offers.fixture_teams_fit(game['home'], game['away'], g['home'], g['away']) for other, g in known)
    result = []
    for offer in free_offers.guide_offers(listings):
        games = [g for g in offer['games'] if g['start'] > now and not listed(offer, g)]
        if offer['sport'] == 'Futebol' and games:
            result.append({**offer, 'games': [{**g, 'start': g['start'].astimezone(free_offers.LISBON).strftime('%Y-%m-%dT%H:%M')}
                                              for g in sorted(games, key=lambda g: g['start'])]})
    return result


def main():
    listings = asyncio.run(DAZNScraper().fetch_schedule())
    if not listings:
        sys.exit('The DAZN guide could not be read.')
    found = new_offers(listings, free_offers.confirmed_offers(), datetime.now(timezone.utc) - timedelta(hours=3))
    for offer in found:
        for game in offer['games']:
            print(game['start'], game['home'], 'x', game['away'])
    if not found:
        print('No new free games.')
        return
    saved = json.loads(free_offers.CONFIRMED.read_text(encoding='utf-8'))
    text = json.dumps(saved + found, ensure_ascii=False, indent=2)
    # One game per line, as the file is kept.
    text = re.sub(r'\{\s+("start": .*?)\s+\}', lambda m: '{' + re.sub(r'\n\s+', ' ', m[1]) + '}', text, flags=re.S)
    free_offers.CONFIRMED.write_text(text + '\n', encoding='utf-8')


if __name__ == '__main__':
    main()
