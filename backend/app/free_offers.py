"""Games a pay broadcaster shows for free, outside its usual rule.

The TV guide never says so: a free DAZN game looks like any other DAZN game. Three sources do:
- DAZN's own programme guide, which lists the plans each game needs. In December 2026 the 20 games
  announced as free had none, while the next Premier League round had them all.
  DAZN refuses GitHub's servers, so find_dazn_offers.py reads it from elsewhere, once a day.
- `data/free_offers.json`, offers someone checked.
- the stories the site already collects in news.json. (DAZN's own news page refuses automatic readers.) A story counts only when it is about
DAZN, says a free account or no subscription is enough, and names the games. Each named game must
then be one the guide has on DAZN, or be in an official fixture list.

A free game gets the extra channel "DAZN App", listed in the row's `free_channels`. The numbered
DAZN channels stay pay channels: the offers are for the app and the website.
"""
import json
import logging
import re
import unicodedata
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

from app.normalizer import fixture_teams_fit
from app.scrapers.base import RawEvent
from app.tv_guide_fallback import make_row

logger = logging.getLogger(__name__)

CONFIRMED = Path(__file__).resolve().parent.parent / 'data' / 'free_offers.json'
NEWS = CONFIRMED.parents[2] / 'frontend' / 'public' / 'news.json'
APP_CHANNEL = 'DAZN App'
LISBON = ZoneInfo('Europe/Lisbon')
# Where DAZN explains how to open an account; its guide has no page per game to link to.
DAZN_PAGE = 'https://www.dazn.com/pt-PT/welcome'
ENOUGH_PAID = 3  # Paid games that prove the guide does state plans for a competition.
SAME_GAME = timedelta(minutes=90)
SOON = timedelta(days=7)

FREE = re.compile(r'\b(?:gratis|gratuit\w*|borla|sem (?:necessidade de )?subscricao)\b')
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


def read_offer(article, now):
    """The free games a news story names, or None when it does not clearly offer any."""
    title, body = article['title'], ' '.join(article.get('paragraphs') or [])
    text, lead = _plain(f'{title} {body}'), _plain(' '.join([title, *(article.get('paragraphs') or [])[:2]]))
    if not ('dazn' in lead and FREE.search(lead) and NO_SUBSCRIPTION.search(text)) or 'feminin' in text:
        return None
    offer = {'channel': APP_CHANNEL, 'account': True, 'source_url': article['link'], 'sport': 'Futebol', 'gender': 'Masculino'}
    one = ONE_GAME.search(title)
    if one:  # Such a story may list the rest of the round too, which is not free.
        return {**offer, 'games': [{'start': None, 'home': one['home'].strip(), 'away': one['away'].strip()}]}
    if not re.search(r'\bjogos\b|\bjornadas?\b', _plain(title)):
        return None
    games, day = [], None
    for found in SCHEDULE.finditer('\n'.join(article.get('schedule') or [])):
        if found['day']:
            month = MONTHS[_plain(found['month'])]
            try:  # The story gives no year: take the one nearest to today.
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


def guide_offers(listings):
    """Games DAZN's guide opens without any plan. In a competition where no game states a plan the
    empty list proves nothing, so it needs paid games beside it."""
    groups = {}
    for event in listings:
        plans = (event.extra or {}).get('plans')
        if plans is not None:
            women = re.search(r"femini|femenin|frauen|women", _plain(f'{event.competition} {event.title}'))
            groups.setdefault((event.competition, event.extra['sport'], 'Feminino' if women else 'Masculino'), []).append((plans, event))
    offers = []
    for (competition, sport, gender), found in groups.items():
        free = [event for plans, event in found if not plans]
        if free and len(found) - len(free) >= ENOUGH_PAID:
            logger.info('Free in the DAZN guide, %s: %s', competition, '; '.join(event.title for event in free))
            games = []
            for event in free:
                home, away = event.title.removesuffix(' (Direto)').split(' x ', 1)
                games.append({'start': event.start_time, 'home': home, 'away': away})
            offers.append({'channel': APP_CHANNEL, 'account': True, 'source_url': DAZN_PAGE, 'sport': sport, 'gender': gender, 'games': games})
    return offers


def news_offers(articles, previous=(), now=None):
    """Offers in the news now, and those already on `previous` rows: stories leave the news after
    three days, often before the games. To end one early, add its address to free_offers.json
    with an empty list of games."""
    now = now or datetime.now(timezone.utc)
    checked = {offer['source_url'] for offer in confirmed_offers()}
    offers = [offer for offer in (read_offer(a, now) for a in articles) if offer and offer['source_url'] not in checked]
    for offer in offers:
        logger.info('Offer in the news: %s: %s', offer['source_url'], '; '.join(f"{g['home']} x {g['away']}" for g in offer['games']))
    known = {}
    for row in previous:
        url = ((row.get('free_channels') or {}).get(APP_CHANNEL) or {}).get('source_url')
        if url and url not in checked | {DAZN_PAGE} and _when(row) >= now - timedelta(hours=3):
            known.setdefault((url, row['sport'], row['gender']), []).append({'start': _when(row), 'home': row['home_team'], 'away': row['away_team']})
    return offers + [{'channel': APP_CHANNEL, 'account': True, 'source_url': url, 'sport': sport, 'gender': gender,
                      'games': games} for (url, sport, gender), games in known.items()]


async def with_free_offers(rows, previous=(), listings=()):
    from app.official_kickoffs import with_official_kickoffs
    try:
        articles = json.loads(NEWS.read_text(encoding='utf-8'))
    except (OSError, ValueError) as exc:
        logger.warning('No news to look for offers in: %s', exc)
        articles = []
    # A game only the offer brought is dropped here and added again below while the offer lasts.
    rows = [row for row in map(without_offers, rows) if row['channels']]
    missing = mark_free(rows, [*confirmed_offers(), *news_offers(articles, previous), *guide_offers(listings)])
    if missing:
        # An official fixture list must know the game and its time; nothing is added on the offer's word alone.
        by_url = {row['kickoff_source_url']: row for row in rows if row.get('kickoff_source_url')}
        for row in await with_official_kickoffs(missing):
            if row.get('time_basis') != 'official':
                continue
            known = by_url.get(row['kickoff_source_url'])
            if known:  # In the guide after all, under another spelling of the clubs.
                [free] = row['free_channels'].values()
                _mark(known, {'channel': APP_CHANNEL, **free})
            else:
                rows.append(row)
    logger.info('Free outside the usual rule: %d games', sum(bool(row.get('free_channels')) for row in rows))
    return sorted(rows, key=_when)

