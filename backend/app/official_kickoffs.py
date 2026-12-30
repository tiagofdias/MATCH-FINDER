"""Official kickoff times for games found in the TV guide.

The guide only says when a programme starts, usually minutes before the game. Public fixture lists
give the kickoff itself: Liga Portugal's own site, ESPN's schedule, open-matchday for the Portuguese leagues ESPN lacks, the
Portuguese basketball federation, Futsal Portugal, and the EuroLeague and EuroCup.
Games in none of them can be confirmed by hand in data/confirmed_kickoffs.json, with a page to prove it.
A game keeps its broadcast time, labelled as such, unless one fixture fits it: nothing is rounded
or guessed.
"""
import asyncio
import csv
import html
import io
import json
import logging
import re
from datetime import datetime, timedelta, timezone
from pathlib import Path
from zoneinfo import ZoneInfo

import httpx

from app.broadcast_policy import LINEAR_CHANNELS
from app.normalizer import fixture_teams_fit, teams_compatible
from app.retry import get_with_retry

logger = logging.getLogger(__name__)

ESPN = 'https://site.api.espn.com/apis/site/v2/sports'
ESPN_DAY = ZoneInfo('America/New_York')  # ESPN files each game under its US Eastern date.
# Sport -> (ESPN list, competition the guide must name, single league). None: any competition.
ESPN_LISTS = {
    'Futebol': ('soccer/all', None, False),
    'Basquetebol': ('basketball/nba', 'nba', True),
    'Hóquei no Gelo': ('hockey/nhl', 'nhl', True),
    'Futebol Americano': ('football/nfl', 'nfl', True),
    'Rugby': ('rugby/270559', 'top 14', True),
}
# https://github.com/oladeeayo/open-matchday: free for non-commercial use with a link to the source.
MATCHDAY = 'oladeeayo/open-matchday'
MATCHDAY_FOLDERS = {
    'liga portugal 2': 'data/POR_2_liga-portugal-2',
    'liga 3': 'data/POR_3_liga-3',
    'taça de portugal': 'data/POR_CUP_taca-de-portugal',
}
MATCHDAY_ZONE = timezone(timedelta(hours=1))  # Fixed UTC+1 all year, per its data dictionary.
# Liga Portugal's calendar names every game but is rebuilt once a day; the page of a game already has the times set
# or changed in today's announcements ("Marcação de jogos", "Alteração de data e hora").
LIGA = 'https://www.ligaportugal.pt/calendars-ics'
LIGA_FILES = {'liga portugal': 'ligaportugalbetclic', 'liga portugal 2': 'ligaportugalmeusuper', 'taça da liga': 'allianzcup'}
LIGA_NAMES = {'L. Lourosa FC': 'Lourosa FC', 'U. Leiria': 'União de Leiria', 'Académico': 'Académico de Viseu', 'AFS': 'AVS'}
SAME_ROUND = timedelta(days=14)  # The two clubs meet again in the other half of the season.
FPB = 'https://www.fpb.pt/'
FPB_GAME = re.compile(r'agenda-date">\s*(\d+) (\w+)\s*<.*?<h2[^>]*>\s*(\d+:\d+)\s*<.*?<h5>([^<]*)</h5>\s*<h3>([^<]*?)\s+vs\s+([^<]*)</h3>', re.S)
MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho', 'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']
# Futsal Portugal shows each reader the time of their own country, so its pages are read for the stored Lisbon time.
FUTSAL = 'https://futsalportugal.com/pt'
FUTSAL_LEAGUES = {('Masculino', 'liga placard'): 26, ('Feminino', 'camp. nacional'): 27}
FUTSAL_GAME = re.compile(r'title="([^"]+?) – ([^"]+?), [^",]*Jornada"\s+onclick="location\.href=\'/pt/gamesheet/(\d+)\'')
INDOOR_NAMES = {'Queluz O Nosso Prego': 'Queluz', 'Cedevita Olimpija Ljubljana': 'Olimpija Ljubljana',
                'Crvena Zvezda Meridianbet Belgrade': 'Estrela Vermelha', 'Armani Olimpia Milan': 'Olimpia Milão'}
EUROLEAGUE = 'https://api-live.euroleague.net/v2/competitions'
EUROLEAGUE_CODES = {'euroliga': ('E', 'euroleague'), 'euroleague': ('E', 'euroleague'), 'eurocup': ('U', 'eurocup')}
CONFIRMED = Path(__file__).resolve().parents[1] / 'data' / 'confirmed_kickoffs.json'
LISBON = ZoneInfo('Europe/Lisbon')
# ESPN's names for clubs the Portuguese guides translate.
PORTUGUESE_NAMES = {'Marseille': 'Marselha', 'Strasbourg': 'Estrasburgo', 'Napoli': 'Nápoles', 'Bologna': 'Bolonha'}
# open-matchday's name for the club the guide calls Lourosa FC (Lusitânia de Lourosa).
MATCHDAY_NAMES = {'Lusitania FC': 'Lourosa FC'}
EARLIEST, LATEST = timedelta(minutes=-10), timedelta(minutes=90)  # Kickoff after the programme starts.
SAME_SLOT = timedelta(minutes=15)


def _when(row):
    return datetime.fromisoformat(row['kickoff_time'])


def espn_list(row):
    """The ESPN list that would hold this game, or None. Only senior men's games are looked up."""
    entry = ESPN_LISTS.get(row['sport'])
    if not entry or row.get('squad') or row['gender'] != 'Masculino':
        return None
    return entry[0] if entry[1] is None or entry[1] in (row.get('competition') or '').lower() else None


def liga_calendar(row):
    if row['sport'] != 'Futebol' or row.get('squad') or row['gender'] != 'Masculino':
        return None
    name = LIGA_FILES.get((row.get('competition') or '').lower())
    return name and f'{LIGA}/{name}.ics'


def _season(row):
    return (_when(row) - timedelta(days=181)).year  # Seasons turn at the end of June.


def _named(row, names):
    competition = (row.get('competition') or '').lower()
    return next((value for name, value in names.items() if name in competition), None)


def indoor_list(row):
    """The page with this basketball or futsal game, or None."""
    if row.get('squad'):
        return None
    if row['sport'] == 'Futsal':
        league = _named(row, {name: number for (gender, name), number in FUTSAL_LEAGUES.items() if gender == row['gender']})
        return league and f'{FUTSAL}/maincompetition/{league}'
    if row['sport'] != 'Basquetebol':
        return None
    code = _named(row, EUROLEAGUE_CODES)
    if code:
        return f'{EUROLEAGUE}/{code[0]}/seasons/{code[0]}{_season(row)}/games' if row['gender'] == 'Masculino' else None
    return f"{FPB}#{row['gender']}" if _named(row, dict.fromkeys(('liga portuguesa', 'camp. nacional', 'liga betclic'), True)) else None


def matchday_file(row):
    if row['sport'] != 'Futebol' or row.get('squad') or row['gender'] != 'Masculino':
        return None
    folder = MATCHDAY_FOLDERS.get((row.get('competition') or '').lower())
    year = _season(row) % 100
    return folder and f'{folder}/fixtures_{year:02}{(year + 1) % 100:02}.csv'


def read_espn(data, single_league=False):
    fixtures = []
    for event in data.get('events') or []:
        try:
            game = event['competitions'][0]
            if game.get('timeValid') is False or event['status']['type']['name'] in ('STATUS_CANCELED', 'STATUS_POSTPONED'):
                continue
            names = {side['homeAway']: [n for n in (side['team'].get('displayName'), side['team'].get('shortDisplayName')) if n]
                     for side in game['competitors']}
            names = {side: known + [PORTUGUESE_NAMES[n] for n in known if n in PORTUGUESE_NAMES] for side, known in names.items()}
            fixtures.append({'kickoff': datetime.fromisoformat(event['date'].replace('Z', '+00:00')),
                             'home': names['home'], 'away': names['away'], 'single_league': single_league,
                             'url': next(link['href'] for link in event['links'] if link['href'].startswith('https://'))})
        except (KeyError, IndexError, TypeError, ValueError, StopIteration):
            continue  # One malformed game must not hide the others.
    return fixtures


def read_matchday(text, path):
    fixtures = []
    for number, line in enumerate(csv.DictReader(io.StringIO(text)), start=2):
        try:
            kickoff = datetime.fromisoformat(f"{line['date']}T{line['time']}").replace(tzinfo=MATCHDAY_ZONE)
            fixtures.append({'kickoff': kickoff.astimezone(timezone.utc), **{side: [n for n in (line[side], MATCHDAY_NAMES.get(line[side])) if n] for side in ('home', 'away')},
                             'single_league': False,
                             'url': f'https://github.com/{MATCHDAY}/blob/master/{path}?plain=1#L{number}'})
        except (KeyError, TypeError, ValueError):
            continue  # No time set yet.
    return fixtures


def _fixture(kickoff, home, away, url):
    home, away = ([n for n in (club, INDOOR_NAMES.get(club), LIGA_NAMES.get(club)) if n] for club in (home, away))
    return {'kickoff': kickoff.astimezone(timezone.utc), 'home': home, 'away': away, 'single_league': False, 'url': url}


def read_liga_calendar(text):
    games = []
    for block in re.sub(r'\r?\n[ \t]', '', text).split('BEGIN:VEVENT')[1:]:
        found = [re.search(rf'^{key}:(.*?)\s*$', block, re.M) for key in ('DTSTART', 'SUMMARY', 'URL')]
        try:
            start, clubs, url = (match[1] for match in found)
            home, away = clubs.split(' - ')
            games.append(_fixture(datetime.strptime(start, '%Y%m%dT%H%M%SZ').replace(tzinfo=timezone.utc), home, away, url))
        except (TypeError, ValueError):
            continue
    return games


def read_liga_game(text, game):
    """The game with the time on its own page, or the calendar's when the page has none. Midnight means no time set."""
    page = re.search(r'id="__NUXT_DATA__"[^>]*>(.*?)</script>', text, re.S)
    values = json.loads(page[1]) if page else []
    for value in values:
        if isinstance(value, dict) and {'matchDate', 'homeTeam', 'awayTeam'} <= value.keys():
            clubs = [values[values[value[side]]['name']] for side in ('homeTeam', 'awayTeam')]
            if clubs == [game['home'][0], game['away'][0]]:
                game = {**game, 'kickoff': datetime.fromisoformat(values[value['matchDate']].replace('Z', '+00:00'))}
                break
    return [game] if game['kickoff'].time() != datetime.min.time() else []


def read_fpb(text, now=None):
    """The federation's agenda, by men and women. It gives no year: the one that puts the game nearest to today."""
    now, lists = now or datetime.now(timezone.utc), {}
    for day, month, time, league, home, away in FPB_GAME.findall(text):
        gender = next((g for g in ('Masculino', 'Feminino') if g[:-1].lower() in league.lower()), None)
        try:
            hour, minute = map(int, time.split(':'))
            kickoff = min((datetime(year, MONTHS.index(month.lower()) + 1, int(day), hour, minute, tzinfo=LISBON)
                           for year in (now.year - 1, now.year, now.year + 1)), key=lambda at: abs(at - now))
        except ValueError:
            continue
        if gender:
            home, away = html.unescape(home).strip(), html.unescape(away).strip()
            lists.setdefault(f'{FPB}#{gender}', []).append(_fixture(
                kickoff, home, away, f"{FPB}#{kickoff:%Y%m%dT%H%M}-{'-'.join(f'{home} {away}'.split())}"))
    return lists


def read_futsal_league(text):
    """Game number -> its clubs, without the sponsor after the slash."""
    return {number: [html.unescape(name).split('/')[0].strip() for name in (home, away)]
            for home, away, number in FUTSAL_GAME.findall(text)}


def read_futsal_game(text, number, clubs):
    stored = re.search(rf'"updatemach":\[\{{"id":{number},"date":"([\d-]+ [\d:]+)"', html.unescape(text))
    return [_fixture(datetime.fromisoformat(stored[1]).replace(tzinfo=LISBON), *clubs, f'{FUTSAL}/gamesheet/{number}')] if stored else []


def read_euroleague(data, site):
    fixtures = []
    for game in data.get('data') or []:
        try:
            if game['confirmedDate'] and game['confirmedHour']:
                # The guide translates and misspells these clubs, so one recognised name settles it.
                fixtures.append({**_fixture(datetime.fromisoformat(game['utcDate'].replace('Z', '+00:00')),
                                            game['local']['club']['name'], game['road']['club']['name'],
                                            f"https://www.euroleaguebasketball.net/en/{site}/#{game['identifier']}"),
                                 'single_league': True})
        except (KeyError, TypeError, ValueError):
            continue
    return fixtures


def confirmed_list(row):
    return None if row.get('squad') else f"confirmed {row['sport']} {row['gender']}"


def read_confirmed(path=CONFIRMED):
    """The games confirmed by hand, listed by sport and men or women so that neither takes the other's time."""
    lists = {}
    for game in json.loads(path.read_text(encoding='utf-8')):
        kickoff = datetime.fromisoformat(game['kickoff_lisbon']).replace(tzinfo=LISBON).astimezone(timezone.utc)
        lists.setdefault(confirmed_list(game), []).append({
            'kickoff': kickoff, 'home': game['home'], 'away': game['away'], 'single_league': False,
            # One page can list many games, and each game needs a link of its own.
            'url': f"{game['source_url']}#{kickoff:%Y%m%dT%H%M}-{'-'.join(game['home'] + game['away']).replace(' ', '')}"})
    return lists


def _fits(row, fixture):
    if not EARLIEST <= fixture['kickoff'] - _when(row) <= LATEST:
        return False
    home, away = row['home_team'], row['away_team']
    if any(fixture_teams_fit(home, away, h, a) for h in fixture['home'] for a in fixture['away']):
        return True
    # In one league a club plays once in that window, so one recognised name settles it.
    return fixture['single_league'] and any(teams_compatible(name, other) for name, others in (
        (home, fixture['home']), (away, fixture['away'])) for other in others)


def _slot_taken(rows, row, kickoff):
    linear = [c for c in row['channels'] if c in LINEAR_CHANNELS]
    return any(other is not row and abs(_when(other) - kickoff) < SAME_SLOT
               and any(c in other['channels'] for c in linear) for other in rows)


def _same_game(game, row, fixture):
    """One game found in two lists, because the operators named its competition differently."""
    return (_when(game) == fixture['kickoff'] and all(game.get(key) == row.get(key) for key in ('sport', 'gender', 'squad'))
            and fixture_teams_fit(game['home_team'], game['away_team'], row['home_team'], row['away_team']))


def apply_kickoffs(rows, fixtures):
    """Rows with the official kickoff where exactly one fixture fits. `fixtures` maps a list to its games."""
    result, by_url = list(rows), {}
    for row in rows:
        fits = {}
        for source in (liga_calendar(row), espn_list(row), matchday_file(row), indoor_list(row), confirmed_list(row)):
            if not fits and source:
                fits = {f['url']: f for f in fixtures.get(source, ()) if _fits(row, f)}
        if len(fits) != 1:
            continue
        fixture = next(iter(fits.values()))
        known = by_url.get(fixture['url']) or next((game for game in by_url.values() if _same_game(game, row, fixture)), None)
        if known:  # The operators spelt the clubs differently: one game, all its channels.
            known['channels'] = list(dict.fromkeys(known['channels'] + row['channels']))
            known['broadcast_evidence'] = known['broadcast_evidence'] + row['broadcast_evidence']
            for key in ('broadcast_urls', 'broadcast_start_times'):
                known[key] = {**row[key], **known[key]}
            known['stream_url'] = known['stream_url'] or row['stream_url']
            result.remove(row)
        elif not _slot_taken(result, row, fixture['kickoff']):
            # 'official' marks a guide row, which the next refresh rebuilds instead of keeping.
            row.update(kickoff_time=fixture['kickoff'].isoformat(), time_basis='official', kickoff_verified=True,
                       kickoff_source_url=fixture['url'])
            by_url[fixture['url']] = row
    return sorted(result, key=_when)


async def fetch_kickoffs(rows):
    """Only the lists and days these rows need. A list that fails leaves its games on broadcast time."""
    wanted = {}
    for row in rows:
        name = espn_list(row)
        if name:
            for margin in (EARLIEST, LATEST):
                day = (_when(row) + margin).astimezone(ESPN_DAY).strftime('%Y%m%d')
                wanted[f'{ESPN}/{name}/scoreboard?dates={day}'] = (name, None)
        path = matchday_file(row)
        if path:
            wanted[f'https://raw.githubusercontent.com/{MATCHDAY}/master/{path}'] = (path, path)
        for page in (liga_calendar(row), indoor_list(row)):
            if page:
                wanted[page.split('#')[0]] = (page, None)
    single = {name for name, _, one_league in ESPN_LISTS.values() if one_league}
    fixtures, limit = {}, asyncio.Semaphore(4)

    async def get(client, url):
        async with limit:
            response = await get_with_retry(client, url)
            response.raise_for_status()
            return response

    async def futsal_game(client, number, clubs):
        try:
            return read_futsal_game((await get(client, f'{FUTSAL}/gamesheet/{number}')).text, number, clubs)
        except httpx.HTTPError as exc:
            logger.warning('Official kickoff unavailable for futsal game %s: %s', number, type(exc).__name__)
            return []

    async def liga_game(client, game):
        try:
            return read_liga_game((await get(client, game['url'])).text, game)
        except (httpx.HTTPError, ValueError, LookupError, TypeError, AttributeError) as exc:
            logger.warning('Page not read for %s, using the calendar: %s', game['url'], type(exc).__name__)
            return read_liga_game('', game)

    async def load(client, url, name, path):
        try:
            response = await get(client, url)
            if path:
                found = {name: read_matchday(response.text, path)}
            elif url.startswith(LIGA):
                rows_here = [row for row in rows if liga_calendar(row) == url]
                games = [game for game in read_liga_calendar(response.text) if any(
                    abs(game['kickoff'] - _when(row)) < SAME_ROUND and fixture_teams_fit(row['home_team'], row['away_team'], h, a)
                    for row in rows_here for h in game['home'] for a in game['away'])]
                found = {name: sum(await asyncio.gather(*(liga_game(client, game) for game in games)), [])}
            elif url == FPB:
                found = read_fpb(response.text)
            elif url.startswith(FUTSAL):
                rows_here = [row for row in rows if indoor_list(row) == url]
                games = {number: clubs for number, clubs in read_futsal_league(response.text).items()
                         if any(fixture_teams_fit(row['home_team'], row['away_team'], *clubs) for row in rows_here)}
                found = {name: sum(await asyncio.gather(*(futsal_game(client, *game) for game in games.items())), [])}
            elif url.startswith(EUROLEAGUE):
                site = next(site for code, site in EUROLEAGUE_CODES.values() if url.startswith(f'{EUROLEAGUE}/{code}/'))
                found = {name: read_euroleague(response.json(), site)}
            else:
                found = {name: read_espn(response.json(), name in single)}
            if url.startswith((LIGA, FPB, FUTSAL, EUROLEAGUE)) and not any(found.values()):
                logger.warning('No official kickoffs read from %s: the page may have changed', url)
            for key, games in found.items():
                fixtures.setdefault(key, []).extend(games)
        except (httpx.HTTPError, ValueError, AttributeError) as exc:
            logger.warning('Official kickoffs unavailable from %s: %s', url, type(exc).__name__)

    async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
        await asyncio.gather(*(load(client, url, *source) for url, source in wanted.items()))
    return fixtures


async def with_official_kickoffs(rows):
    rows = apply_kickoffs(rows, {**await fetch_kickoffs(rows), **read_confirmed()})
    late = [f"{r['home_team']} x {r['away_team']}" for r in rows if r.get('time_basis') == 'broadcast']
    logger.info('Official kickoff for %d of %d games; broadcast time kept for: %s',
                len(rows) - len(late), len(rows), '; '.join(late) or 'none')
    return rows
