"""Schedule built from the operators' TV guide, for when zerozero gives nothing.

zerozero answers GitHub's runners with an anti-bot page, so the automatic refresh cannot
rely on it. The TV guide names the game, the channel and when the *broadcast* starts, which
is not a verified kickoff: rows start with `time_basis: "broadcast"` and `kickoff_verified: false`,
and the site labels their time accordingly. official_kickoffs.py then sets the real kickoff
(`time_basis: "official"`) on the games it finds in a public fixture list.

The official streams the refresh already read (RTP Desporto and LivemodeTV on YouTube, RTP's own
calendar) are added on top: a stream joins the one guide game it fits, with its link, or becomes
a row of its own when its category is stated.

Sport and gender come only from explicit words or from competitions listed here. Anything
else is withheld and named in the run summary, never guessed.
"""
import hashlib
import logging
import re
import unicodedata
from datetime import datetime, timedelta, timezone

from app.broadcast_policy import LINEAR_CHANNELS
from app.competition_classifier import classify_competition
from app.filtering import should_include
from app.kickoff import detect_squad
from app.normalizer import (clean_team_name_for_matching, fixture_teams_fit, format_display_name,
                            is_generic_placeholder_team, is_unresolved_team, normalize_channel_name,
                            parse_teams_from_title)

logger = logging.getLogger(__name__)

_RAW = 'https://raw.githubusercontent.com/LITUATUI/M3UPT/main/EPG'
# The first feed names the game; the second adds games and channels the first one lacks.
GUIDE_FEEDS = [
    {'url': f'{_RAW}/epg-meo-pt.xml.xz', 'format': 'xz', 'feed_type': 'operator'},
    {'url': f'{_RAW}/epg-nos-pt.xml.xz', 'format': 'xz', 'feed_type': 'operator'},
]

LIVE = re.compile(r'\b(?:direto|directo|ao vivo)\b', re.I)
MATCHUP = re.compile(r'\s(?:x|vs\.?)\s', re.I)
SAME_SLOT = timedelta(minutes=15)   # One linear channel, one game per slot (see test_export_invariants).
SAME_GAME = timedelta(minutes=90)
REPEAT_WINDOW = timedelta(hours=12)

SPORT_WORDS = [
    ('Futsal', r'\bfutsal\b'),
    ('Futebol de Praia', r'\bfutebol de praia\b'),
    ('Futebol Americano', r'\bfutebol americano\b|\bnfl\b'),
    ('Basquetebol', r'\bbasquetebol\b|\bw?nba\b|\bliga acb\b|\beuroliga\b|\beuroleague\b|\beurocup\b|\bfiba\b'),
    ('Andebol', r'\bandebol\b|\behf\b'),
    ('Voleibol', r'\bvoleibol\b|\bcev\b'),
    ('Hóquei no Gelo', r'\bnhl\b|\bhoquei no gelo\b'),
    ('Hóquei', r'\bhoquei\b'),
    ('Rugby', r'\brugby\b|\btop 14\b'),
]
WOMEN = re.compile(r"\bfeminin[oa]s?\b|\bfem\b|\bwomen'?s?\b|\bliga bpi\b|\buwcl\b|\bn?wsl\b|\bwnba\b")
# Football competitions that are men's unless the listing says otherwise.
MENS_FOOTBALL = re.compile('|'.join((
    r'\bprimeira liga\b', r'\bsegunda liga\b', r'\bliga portugal\b', r'\bliga 3\b', r'\bliga next gen\b',
    r'\bliga revelacao\b', r'\btaca de portugal\b', r'\btaca da liga\b', r'\ballianz cup\b',
    r'\bsupertaca candido\b', r'\bcampeonato de portugal\b',
    r'\bpremier league\b', r'\befl\b', r'\bchampionship\b', r'\bfa cup\b', r'\bcarabao cup\b', r'\bcommunity shield\b',
    r'\bla ?liga\b', r'\bcopa del rey\b', r'\btaca do rei\b', r'\bsupertaca de (?:espanha|italia|franca|alemanha)\b',
    r'\bsupercoppa\b', r'\bserie [ab]\b', r'\bcoppa italia\b', r'\btaca de (?:italia|franca|alemanha|inglaterra)\b',
    r'\bbundesliga\b', r'\bdfb[- ]pokal\b', r'\bligue [12]\b', r'\bliga francesa\b', r'\bcoupe de france\b',
    r'\beredivisie\b', r'\bliga (?:escocesa|belga|turca|saudita|holandesa)\b', r'\bscottish premiership\b',
    r'\bjupiler\b', r'\bsaudi (?:pro league|super cup)\b', r'\bmls\b', r'\bbrasileirao\b', r'\bcampeonato brasileiro\b',
    r'\blibertadores\b', r'\bsul-?americana\b', r'\bsudamericana\b', r'\bcopa (?:argentina|do brasil)\b',
    r'\buefa (?:champions|europa|conference|nations|youth) league\b', r'\bliga dos campeoes\b', r'\bliga europa\b',
    r'\bliga conferencia\b', r'\bliga das nacoes\b',
)))
MENS_OTHER = {
    'Basquetebol': re.compile(r'\bnba\b|\bliga acb\b|\beuroliga\b|\beuroleague\b|\beurocup\b|\bfiba europe cup\b|\bliga betclic\b|\bliga dos campeoes\b'),
    'Hóquei no Gelo': re.compile(r'\bnhl\b'),
    'Rugby': re.compile(r'\btop 14\b|\bsix nations\b|\bseis nacoes\b|\bchampions cup\b|\bchallenge cup\b'),
    'Futebol Americano': re.compile(r'\bnfl\b'),
    'Futsal': re.compile(r'\bliga placard\b'),
}
# Guide names -> the names the site already uses, so filters and colours keep working.
COMPETITION_ALIASES = {
    'primeira liga': 'Liga Portugal', 'liga portugal betclic': 'Liga Portugal', 'segunda liga': 'Liga Portugal 2',
    'taca da liga allianz cup': 'Taça da Liga', 'allianz cup': 'Taça da Liga',
    'liga next gen sub23': 'Liga Next Gen', 'nfl domestic': 'NFL', 'euroliga': 'EuroLeague', 'eurocup': 'EuroCup',
}


def _plain(text):
    text = unicodedata.normalize('NFKD', text or '')
    return re.sub(r'\s+', ' ', ''.join(c for c in text if not unicodedata.combining(c))).strip().lower()


def categorise(text):
    """(sport, gender) stated by the listing or implied by its competition; None where unknown."""
    text = _plain(text)
    sport = next((name for name, words in SPORT_WORDS if re.search(words, text)), None)
    men = MENS_FOOTBALL.search(text)
    if sport is None and (men or re.search(r'\bfutebol\b|\bliga bpi\b|\buefa\b|\buwcl\b|\bn?wsl\b', text)):
        sport = 'Futebol'
    if sport is None:
        return None, None
    if WOMEN.search(text):
        return sport, 'Feminino'
    if re.search(r'\bmasculin[oa]\b', text) or (men if sport == 'Futebol' else
            sport in MENS_OTHER and MENS_OTHER[sport].search(text)):
        return sport, 'Masculino'
    return sport, None


def competition_name(title, description=''):
    """"A x B - Liga (Direto)" and "Liga - A x B (Direto)" both name the competition beside the game."""
    segments = [s.strip() for s in re.split(r'\s+[-–—]\s+', re.sub(r'\([^)]*\)', '', title or ''))]
    named = [re.sub(r'^\w[\w ]*:\s*', '', s) for s in segments if s and not MATCHUP.search(f' {s} ')]
    if named and named[0]:
        return named[0]
    said = re.search(r'a contar para (?:a|o|as|os)\s+([^.]+)', description or '', re.I)
    return said.group(1).strip() if said else None


def read_teams(event):
    """The two clubs a programme or stream names, or None when it is not a game."""
    if not MATCHUP.search(event.title or '') or not should_include(event.title, None, event.extra or {}):
        return None
    game = next((s for s in re.split(r'\s+[-–—]\s+', re.sub(r'\([^)]*\)', '', event.title)) if MATCHUP.search(s)), '')
    label = re.match(r'\s*([^:]{3,40}):\s*', game)
    if label:
        # "Basquetebol: A x B" is a game; "Especial: A x B" is the show before or after it.
        if categorise(label.group(1))[0] is None:
            return None
        game = game[label.end():]
    teams = parse_teams_from_title(game.strip())
    if not teams or any(is_unresolved_team(t) or is_generic_placeholder_team(t) for t in teams):
        return None
    home, away = map(format_display_name, teams)
    if clean_team_name_for_matching(home) == clean_team_name_for_matching(away):
        return None
    return home, away


def read_listing(event):
    """One guide programme -> (row, reason it was withheld). Both None when it is not a live game."""
    extra = event.extra or {}
    subtitle, description = extra.get('sub_title') or '', extra.get('description') or ''
    if not LIVE.search(f'{event.title} {subtitle} {description}'):
        return None, None
    teams = read_teams(event)
    if not teams:
        return None, None
    raw_competition = competition_name(event.title, description)
    sport, gender = categorise(f'{event.title} {subtitle} {description}')
    if not sport or not gender:
        return None, f'{raw_competition or event.title}'
    return make_row(event, teams, sport, gender, raw_competition, detect_squad(event.title, subtitle)), None


def _start(event):
    start = event.start_time if event.start_time.tzinfo else event.start_time.replace(tzinfo=timezone.utc)
    return start.astimezone(timezone.utc)


def make_row(event, teams, sport, gender, raw_competition, squad, source='tv_guide'):
    extra = event.extra or {}
    home, away = teams
    competition = COMPETITION_ALIASES.get(_plain(raw_competition)) or classify_competition(raw_competition)
    if sport != 'Futebol' and competition and _plain(sport) not in _plain(competition):
        competition = f"{'Hóquei' if sport.startswith('Hóquei') else sport} - {competition}"
    start = _start(event)
    channel = normalize_channel_name(event.channel)
    url = extra.get('url')
    # Same game, same id on every refresh, even if the guide moves the start by some minutes.
    identity = '|'.join([start.strftime('%Y-%m-%d'), *sorted(map(clean_team_name_for_matching, (home, away))),
                         sport, gender, squad or ''])
    return {
        'id': int(hashlib.sha256(identity.encode()).hexdigest()[:8], 16) & ((1 << 31) - 1),
        'home_team': home, 'away_team': away, 'kickoff_time': start.isoformat(),
        'time_basis': 'broadcast', 'kickoff_verified': False, 'classification_verified': True,
        'kickoff_source_url': None, 'channels': [channel],
        'broadcast_evidence': [{'source': source, 'source_url': extra.get('source_url') or url, 'programme': event.title,
                                'channel': channel, 'territory': 'PT', 'broadcast_start': start.isoformat(),
                                'status': 'accepted',
                                'verification': 'tv_guide' if source == 'tv_guide' else 'official_broadcaster'}],
        'competition': competition, 'status': 'scheduled', 'source': 'xmltv', 'sport': sport, 'gender': gender,
        'squad': squad, 'stream_url': url, 'broadcast_urls': {channel: url} if url else {},
        'broadcast_start_times': {channel: start.isoformat()}, 'stadium': None,
    }


def _when(row):
    return datetime.fromisoformat(row['kickoff_time'])


def _same_game(a, b):
    # Verified rows carry the real kickoff, guide rows the broadcast start: compare within the window.
    return (all(a.get(k) == b.get(k) for k in ('sport', 'gender', 'squad')) and abs(_when(a) - _when(b)) <= SAME_GAME
            and fixture_teams_fit(a['home_team'], a['away_team'], b['home_team'], b['away_team']))


def _slot_taken(rows, row, known=None):
    channel = row['channels'][0]
    return channel in LINEAR_CHANNELS and any(r is not known and channel in r['channels']
                                              and abs(_when(r) - _when(row)) < SAME_SLOT for r in rows)


def _add_channel(known, row):
    channel = row['channels'][0]
    if channel not in known['channels']:
        known['channels'].append(channel)
        known['broadcast_evidence'] = known.get('broadcast_evidence', []) + row['broadcast_evidence']
        known['broadcast_start_times'] = {**(known.get('broadcast_start_times') or {}), **row['broadcast_start_times']}
    if row['stream_url']:
        known['stream_url'] = row['stream_url']
        known['broadcast_urls'] = {**(known.get('broadcast_urls') or {}), **row['broadcast_urls']}


def _stream_fits(row, event, teams, sport, gender, squad):
    """A stream may open hours before the game with a pre-show, but starts at most SAME_GAME after it."""
    return (sport in (None, row['sport']) and gender in (None, row['gender']) and row.get('squad') == squad
            and -SAME_GAME <= _when(row) - _start(event) <= REPEAT_WINDOW
            and fixture_teams_fit(row['home_team'], row['away_team'], *teams))


def add_streams(rows, streams, upcoming):
    """Attach official streams to `rows`, in place. Returns the titles withheld because it is not
    known, or not certain, which game they show."""
    withheld = set()

    def skipped(event, reason):
        logger.info('Stream skipped: %s, starts %s: %s', event.title, _start(event).isoformat(), reason)
    # RTP's calendar names competitions and YouTube titles often do not, so it goes first.
    for event in sorted(streams, key=lambda e: (e.extra or {}).get('source') != 'rtp'):
        teams = read_teams(event)
        if not teams:
            skipped(event, 'not a game between two teams')
            continue
        if not upcoming({'kickoff_time': _start(event).isoformat()}):
            skipped(event, 'outside the dates shown')
            continue
        sport, gender = categorise(f"{event.title} {event.competition or ''}")
        squad = detect_squad(event.title, event.competition)
        row = None
        if sport and gender:
            stated = next(iter(event.title.split(' | ')[1:]), None)
            row = make_row(event, teams, sport, gender, event.competition or stated or competition_name(event.title),
                           squad, event.extra['source'])
        fits = [r for r in rows if _stream_fits(r, event, teams, sport, gender, squad)]
        if len(fits) == 1:
            _add_channel(fits[0], row or make_row(event, teams, fits[0]['sport'], fits[0]['gender'], None,
                                                  fits[0].get('squad'), event.extra['source']))
        # LivemodeTV puts slogans beside the club names, so its titles never name a new game.
        elif row and not fits and event.extra['source'] != 'youtube' and not _slot_taken(rows, row):
            rows.append(row)
        else:
            withheld.add(event.title)
            skipped(event, 'no single game fits')
    return withheld


def without_repeats(rows):
    """The same clubs do not meet twice in a day: a later showing is a repeat, even when marked live."""
    kept = []
    # A verified game always outlives a guide row; otherwise the first showing is the live one.
    for row in sorted(rows, key=lambda r: (not r.get('kickoff_verified'), _when(r))):
        if not any(all(row.get(k) == other.get(k) for k in ('sport', 'gender', 'squad'))
                   and (_when(row).date() == _when(other).date() or abs(_when(row) - _when(other)) < REPEAT_WINDOW)
                   and fixture_teams_fit(row['home_team'], row['away_team'], other['home_team'], other['away_team'])
                   for other in kept):
            kept.append(row)
    return sorted(kept, key=_when)


def build_schedule(events, previous=(), now=None, days=30, streams=()):
    """Games on now or later. `previous` (still-valid verified games) keep their verified kickoff.
    Returns (rows, names of competitions withheld because their category is unknown)."""
    now = now or datetime.now(timezone.utc)
    def upcoming(row):
        return now - timedelta(hours=3) <= _when(row) <= now + timedelta(days=days)
    rows = [{**row, 'channels': list(row['channels'])} for row in previous
            if row.get('kickoff_verified') and not row.get('time_basis') and row.get('channels') and upcoming(row)]
    withheld = set()
    for event in events:
        row, reason = read_listing(event)
        if reason:
            withheld.add(reason)
        if row is None or not upcoming(row):
            continue
        known = next((r for r in rows if _same_game(r, row)), None)
        # The other operator may spell the clubs differently: same channel and slot is the same programme.
        if _slot_taken(rows, row, known):
            continue
        if known is None:
            rows.append(row)
        else:
            _add_channel(known, row)
    rows = without_repeats(rows)
    withheld |= add_streams(rows, streams, upcoming)
    if withheld:
        logger.warning('TV guide: withheld, sport or gender unknown: %s', '; '.join(sorted(withheld)))
    return without_repeats(rows), sorted(withheld)


async def fetch_schedule(previous=(), streams=()):
    from app.official_kickoffs import with_official_kickoffs
    from app.scrapers.xmltv import XMLTVScraper
    rows, withheld = build_schedule(await XMLTVScraper(feeds=GUIDE_FEEDS).fetch_schedule(), previous, streams=streams)
    return await with_official_kickoffs(rows), withheld
