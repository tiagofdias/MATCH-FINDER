"""DAZN Portugal's own programme guide (epg.discovery.indazn.com, no key).

The guide names the event but not a linear channel number (IsLinear is false,
LinearProvider/LinearSchedule are empty), so its listings mean "on DAZN".
zerozero keeps supplying the DAZN channel number.
"""
import logging
import re
from datetime import datetime, timedelta, timezone

import httpx

from app.scrapers.base import BaseScraper, RawEvent

logger = logging.getLogger(__name__)

LIVE_TYPES = {'UpComing', 'Live', 'CatchUp'}
AGE_TOKEN = re.compile(r'\s*\b(?:U|Sub-?|Under\s?)\d{2}\b', re.I)


def _when(value):
    if not value:
        return None
    try:
        parsed = datetime.fromisoformat(str(value).replace('Z', '+00:00'))
    except ValueError:
        return None
    return parsed.astimezone(timezone.utc) if parsed.tzinfo else None


def parse_epg(data, source_url):
    events = []
    for tile in (data or {}).get('Tiles') or []:
        if not isinstance(tile, dict) or tile.get('Type') not in LIVE_TYPES:
            continue
        start, published = _when(tile.get('Start')), _when(tile.get('DisplayDate'))
        # Published only after kick-off: a delayed replay, not a live broadcast.
        if start is None or (published and published > start):
            continue
        teams = [c.get('Title', '').strip() for c in tile.get('Contestants') or [] if isinstance(c, dict)]
        if len(teams) != 2 or not all(teams):
            continue
        competition = (tile.get('Competition') or {}).get('Title') or ''
        sport = (tile.get('Sport') or {}).get('Title') or ''
        label = f'{sport} - {competition}' if sport and sport.lower() not in competition.lower() else competition
        # The age group is matched as the fixture's squad, so it leaves the club name.
        home, away = (AGE_TOKEN.sub('', team).strip() or team for team in teams)
        events.append(RawEvent(title=f'{home} x {away} (Direto)', start_time=start, channel='DAZN',
            competition=label, end_time=_when(tile.get('End')),
            extra={'source': 'dazn', 'source_url': source_url, 'channel': 'DAZN', 'feed_type': 'official',
                   'programme_title': tile.get('Title'), 'description': tile.get('Title') or '',
                   'original_row': tile.get('Title'), 'squad_hint': ' '.join(teams),
                   'dazn_event_id': tile.get('EventId'), 'is_linear': bool(tile.get('IsLinear')),
                   'linear_provider': tile.get('LinearProvider'),
                   # The plans that open this game. An empty list opens it to any account (app/free_offers.py).
                   'plans': tile.get('EntitlementIds'), 'sport': sport}))
    return events


class DAZNScraper(BaseScraper):
    name = 'dazn'
    url = 'https://epg.discovery.indazn.com/eu/v5/Epg'
    days = 14

    async def fetch_schedule(self, target_date=None):
        today = (target_date or datetime.now(timezone.utc)).date()
        events = []
        async with httpx.AsyncClient(timeout=25, headers={'User-Agent': 'Mozilla/5.0'}) as client:
            for offset in range(-1, self.days):
                day = (today + timedelta(days=offset)).isoformat()
                params = {'date': day, 'country': 'pt', 'languageCode': 'pt', 'openBrowse': 'true', 'timeZoneOffset': 0}
                try:
                    response = await client.get(self.url, params=params)
                    response.raise_for_status()
                    events += parse_epg(response.json(), str(response.url))
                except (httpx.HTTPError, ValueError) as exc:
                    logger.warning('DAZN guide unavailable for %s: %s', day, exc)
        logger.info('DAZN: parsed %d live listings', len(events))
        return events
