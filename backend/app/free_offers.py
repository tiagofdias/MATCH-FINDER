"""Games a pay broadcaster shows for free, outside its usual rule.

The TV guide never says so: a free DAZN game looks like any other DAZN game. Two sources do:
`data/free_offers.json`, offers someone checked, and DAZN Portugal's own news page, read on every
refresh. A page counts only when its address says "grátis", its text says no subscription is needed
and it names the games. Each named game must then be one the guide has on DAZN, or be in an official
fixture list.

A free game gets the extra channel "DAZN App", listed in the row's `free_channels`. The numbered
DAZN channels stay pay channels: the offers are for the app and the website.
"""
import json
import logging
import re
import unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path
from urllib.parse import urljoin, urlsplit
from zoneinfo import ZoneInfo

import httpx
from bs4 import BeautifulSoup

from app.normalizer import fixture_teams_fit
from app.retry import get_with_retry
from app.scrapers.base import RawEvent
from app.tv_guide_fallback import make_row

logger = logging.getLogger(__name__)

CONFIRMED = Path(__file__).resolve().parent.parent / 'data' / 'free_offers.json'
APP_CHANNEL = 'DAZN App'
DAZN_NEWS = 'https://www.dazn.com/pt-PT/news/sport/futebol/289u5typ3vp4ifwh5thalohmq'
LISBON = ZoneInfo('Europe/Lisbon')
SAME_GAME = timedelta(minutes=90)
SOON = timedelta(days=7)
MAX_PAGES = 10

FREE_ADDRESS = re.compile(r'\b(?:gratis|gratuit\w*|borla)\b')
NO_SUBSCRIPTION = re.compile(r'\bconta gratuita\b|\bsem (?:necessidade de |precisar de |qualquer )?(?:uma )?(?:subscricao|subscrever)\b')
MONTHS = {name: number for number, name in enumerate(
    'janeiro fevereiro marco abril maio junho julho agosto setembro outubro novembro dezembro'.split(), 1)}
_TEAM = r"[^\W\d_][\w.'’& \-]{1,34}?"
_VERSUS = r'[ ](?:x|vs\.?)[ ]'
SCHEDULE = re.compile(
    rf"\b(?P<day>\d{{1,2}})\s+de\s+(?P<month>{'|'.join(MONTHS)}|março)\b"
    rf"|\b(?P<hour>[01]?\d|2[0-3])[h:](?P<minute>[0-5]\d)?\s*[:\-–—|]?\s*(?P<home>{_TEAM}){_VERSUS}(?P<away>{_TEAM})(?=\s*(?:[\n(,;|]|\.\s|$))", re.I)
ONE_GAME = re.compile(rf"\bgr[aá]tis\s+(?:o\s+)?(?P<home>{_TEAM}){_VERSUS}(?P<away>{_TEAM})(?=\s*(?:[!?:,;(|\n]|\.\s|$))", re.I)


def _plain(text):
    return ''.join(c for c in unicodedata.normalize('NFKD', text or '') if not unicodedata.combining(c)).lower()


def _utc(local):
    return local.replace(tzinfo=LISBON).astimezone(timezone.utc)


def confirmed_offers():
    offers = json.loads(CONFIRMED.read_text(encoding='utf-8'))
    return [{**offer, 'games': [{**game, 'start': _utc(datetime.fromisoformat(game['start']))} for game in offer['games']]}
            for offer in offers]


def offer_links(html, base=DAZN_NEWS):
    """The stories on the news page whose address says something is free."""
    soup = BeautifulSoup(html, 'html.parser')
    links = (urljoin(base, a['href']).split('#')[0].split('?')[0] for a in soup.find_all('a', href=True))
    return list(dict.fromkeys(link for link in links if urlsplit(link).hostname == 'www.dazn.com'
                              and '/news/' in link and FREE_ADDRESS.search(link.replace('-', ' '))))[:MAX_PAGES]


def read_offer(html, url, now):
    """The free games a DAZN story names, or None when it does not clearly offer any."""
    soup = BeautifulSoup(html, 'html.parser')
    heading = soup.find('h1')
    title = heading.get_text(' ', strip=True) if heading else ''
    body = soup.find('article') or soup.find('main') or soup
    for extra in body.find_all(['script', 'style', 'nav', 'footer', 'aside']):
        extra.decompose()
    text = re.sub(r'[ \t\xa0]+', ' ', body.get_text('\n', strip=True))
    if not NO_SUBSCRIPTION.search(re.sub(r'\s+', ' ', _plain(text))) or 'feminin' in _plain(f'{title} {url}'):
        return None
    offer = {'channel': APP_CHANNEL, 'account': True, 'source_url': url, 'sport': 'Futebol', 'gender': 'Masculino'}
    one = ONE_GAME.search(title)
    if one:  # Such a story may list the rest of the round too, which is not free.
        return {**offer, 'games': [{'start': None, 'home': one['home'].strip(), 'away': one['away'].strip()}]}
    if not re.search(r'\bjogos\b|\bjornadas?\b', _plain(title)):
        return None
    games, day = [], None
    for found in SCHEDULE.finditer(text):
        if found['day']:
            month = MONTHS[_plain(found['month'])]
            try:  # The page gives no year: take the one nearest to today.
                day = min((datetime(year, month, int(found['day'])) for year in (now.year - 1, now.year, now.year + 1)),
                          key=lambda date: abs(_utc(date) - now))
            except ValueError:
                day = None
        elif day:
            start = _utc(day.replace(hour=int(found['hour']), minute=int(found['minute'] or 0)))
            games.append({'start': start, 'home': found['home'].strip(), 'away': found['away'].strip()})
    return {**offer, 'games': games} if games else None


def _when(row):
    return datetime.fromisoformat(row['kickoff_time'])


def _find(rows, offer, game, now):
    """The one guide game this is. A game without a date must be the only such game in the coming week."""
    fits = [row for row in rows if row['sport'] == offer['sport'] and row['gender'] == offer['gender'] and not row.get('squad')
            and (abs(_when(row) - game['start']) <= SAME_GAME if game['start']
                 else now - timedelta(hours=3) <= _when(row) <= now + SOON)
            and fixture_teams_fit(row['home_team'], row['away_team'], game['home'], game['away'])]
    return fits[0] if len(fits) == 1 else None


def _mark(row, offer):
    channel, url = offer['channel'], offer['source_url']
    row.setdefault('free_channels', {}).setdefault(channel, {'account': bool(offer.get('account')), 'source_url': url})
    if channel in row['channels']:
        return
    row['channels'] = [*row['channels'], channel]
    row['broadcast_urls'] = {**(row.get('broadcast_urls') or {}), channel: url}
    row['broadcast_evidence'] = [*(row.get('broadcast_evidence') or []), {
        'source': 'dazn', 'source_url': url, 'channel': channel, 'territory': 'PT',
        'status': 'accepted', 'verification': 'official_broadcaster'}]


def without_offers(row):
    """The row as the guide has it. A row kept from the last export must not keep an offer that ended."""
    free = row.get('free_channels') or {}
    if not free:
        return row
    row = {**row, 'channels': [c for c in row['channels'] if c not in free],
           'broadcast_urls': {c: url for c, url in (row.get('broadcast_urls') or {}).items() if c not in free},
           'broadcast_evidence': [e for e in row.get('broadcast_evidence') or [] if e.get('channel') not in free]}
    del row['free_channels']
    return row


def mark_free(rows, offers, now=None):
    """Mark the guide's games in place. Returns rows for the free games the guide lacks, still to be
    confirmed by an official fixture list."""
    now = now or datetime.now(timezone.utc)
    missing = []
    for offer in offers:
        family = offer['channel'].split()[0]
        competitions = {offer['competition']} if offer.get('competition') else set()
        lacking = []
        for game in offer['games']:
            row = _find(rows, offer, game, now)
            if row and any(c.startswith(family) for c in row['channels']):
                _mark(row, offer)
                competitions.add(row['competition'])
            elif row and offer.get('competition'):  # Checked by a person: the guide lacks the broadcaster.
                _mark(row, offer)
            elif row is None and game['start'] and game['start'] >= now - timedelta(hours=3):
                lacking.append(game)
        if len(competitions) != 1:
            continue  # Which competition the other games belong to would be a guess.
        for game in lacking:
            if _find(missing, offer, game, now):
                continue
            event = RawEvent(title=f"{game['home']} x {game['away']}", start_time=game['start'], channel=offer['channel'],
                             extra={'source': 'dazn', 'source_url': offer['source_url']})
            row = make_row(event, (game['home'], game['away']), offer['sport'], offer['gender'], competitions.copy().pop(), None, 'dazn')
            row['channels'], row['broadcast_evidence'], row['broadcast_start_times'] = [], [], {}
            _mark(row, offer)
            missing.append(row)
    return missing


async def fetch_offers(previous=(), now=None):
    """Offers on DAZN's news page now, and those behind `previous` rows whose page still says so."""
    now = now or datetime.now(timezone.utc)
    known = {}
    for row in previous:
        for channel, free in (row.get('free_channels') or {}).items():
            if channel == APP_CHANNEL and _when(row) >= now - timedelta(hours=3):
                known.setdefault(free['source_url'], []).append(row)
    checked = {offer['source_url'] for offer in confirmed_offers()}
    offers = []
    async with httpx.AsyncClient(timeout=25, follow_redirects=True, headers={
            'User-Agent': 'Mozilla/5.0', 'Accept-Language': 'pt-PT,pt;q=0.9'}) as client:
        async def page(url):
            response = await get_with_retry(client, url)
            response.raise_for_status()
            return response.text
        try:
            links = offer_links(await page(DAZN_NEWS))
            logger.info('DAZN news: %d stories about something free', len(links))
        except httpx.HTTPError as exc:
            logger.warning('DAZN news unavailable: %s', exc)
            links = []
        for url in dict.fromkeys([*links, *known]):
            if url in checked:
                continue
            try:
                offer = read_offer(await page(url), url, now)
            except httpx.HTTPError as exc:
                logger.warning('DAZN story unavailable: %s: %s', url, exc)
                # Not read is not the same as withdrawn: keep what it said last time.
                offer = known.get(url) and {
                    'channel': APP_CHANNEL, 'account': True, 'source_url': url, 'sport': 'Futebol', 'gender': 'Masculino',
                    'games': [{'start': _when(r), 'home': r['home_team'], 'away': r['away_team']} for r in known[url]]}
            if offer:
                logger.info('DAZN offer: %s: %s', url, '; '.join(f"{g['home']} x {g['away']}" for g in offer['games']))
                offers.append(offer)
    return offers


async def with_free_offers(rows, previous=()):
    from app.official_kickoffs import with_official_kickoffs
    rows = [without_offers(row) for row in rows]
    missing = mark_free(rows, [*confirmed_offers(), *await fetch_offers(previous)])
    if missing:
        # An official fixture list must know the game and its time; nothing is added on the offer's word alone.
        rows += [row for row in await with_official_kickoffs(missing) if row.get('time_basis') == 'official']
    logger.info('Free outside the usual rule: %d games', sum(bool(row.get('free_channels')) for row in rows))
    return sorted(rows, key=_when)


if __name__ == '__main__':  # python -m app.free_offers: show what DAZN offers now, without changing anything.
    import asyncio
    logging.basicConfig(level=logging.INFO, format='%(message)s')
    for found in asyncio.run(fetch_offers()):
        print(json.dumps(found, ensure_ascii=False, default=str, indent=1))
