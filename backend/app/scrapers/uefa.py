"""Official UEFA fixture list (match.uefa.com, no key) as a kickoff/age cross-check.

UEFA wins on kickoff. A zerozero fixture in a UEFA competition with no UEFA
counterpart is withheld. If UEFA is unreachable for a competition, that
competition is left exactly as zerozero listed it.
"""
import logging
import re
from datetime import datetime, timedelta, timezone

import httpx

logger = logging.getLogger(__name__)

API = 'https://match.uefa.com/v5/matches'
# Verified by probing the API on 2026-11-10 (competition.code in brackets).
UCL, UEL, UECL, UYL, UWCL, UNL = 1, 14, 2019, 2008, 28, 2014  # UCL, UEL, UECL, UYL, UWCL, UNL
KICKOFF_TOLERANCE = timedelta(minutes=5)


def uefa_competition_id(match):
    """UEFA competition a fixture belongs to, or None when it is not (or not surely) one we check."""
    if match.sport != 'Futebol':
        return None
    name = (match.competition or '').strip().lower()
    if name == 'uefa youth league':
        return UYL
    if match.squad:
        return None
    if name == 'uefa champions league':
        return {'Masculino': UCL, 'Feminino': UWCL}.get(match.gender)
    if match.gender != 'Masculino':
        return None
    if name == 'uefa europa league':
        return UEL
    if name == 'uefa conference league':
        return UECL
    if name.startswith('uefa nations league'):
        return UNL
    return None


def _squad(item):
    team_type = ((item.get('homeTeam') or {}).get('teamTypeDetail') or '').upper()
    age = re.search(r'_U(\d{2})$', team_type)
    if age:
        return f'Sub-{age.group(1)}'
    if team_type.endswith('_YOUTH'):
        return 'Sub-19'  # UEFA Youth League is an under-19 competition.
    return None


def _names(team):
    translations = team.get('translations') or {}
    names = [team.get('internationalName'), team.get('teamCode')]
    for field in ('displayName', 'shortName', 'displayOfficialName'):
        names += [(translations.get(field) or {}).get(lang) for lang in ('PT', 'EN')]
    return [name for name in dict.fromkeys(names) if name]


def parse_matches(items):
    fixtures = []
    for item in items if isinstance(items, list) else []:
        try:
            home, away = item['homeTeam'], item['awayTeam']
            if home.get('isPlaceHolder') or away.get('isPlaceHolder'):
                continue
            kickoff = datetime.fromisoformat(item['kickOffTime']['dateTime'].replace('Z', '+00:00'))
            if kickoff.tzinfo is None:
                continue
            fixtures.append({'id': str(item['id']), 'competition_id': int(item['competition']['id']),
                'kickoff': kickoff.astimezone(timezone.utc).replace(tzinfo=None), 'squad': _squad(item),
                'home': _names(home), 'away': _names(away), 'status': item.get('status')})
        except (KeyError, TypeError, ValueError, AttributeError):
            continue
    return fixtures


async def fetch_competition(client, competition_id, start, end, page=100):
    items = []
    for offset in range(0, 20 * page, page):
        response = await client.get(API, params={'competitionId': competition_id, 'fromDate': start.isoformat(),
            'toDate': end.isoformat(), 'limit': page, 'offset': offset, 'order': 'ASC'})
        response.raise_for_status()
        batch = response.json()
        if not isinstance(batch, list):
            raise ValueError('unexpected UEFA response')
        items += batch
        if len(batch) < page:
            break
    return parse_matches(items)


async def fetch_fixtures(competition_ids, days=30, today=None):
    """{competition id: fixtures}; a competition whose request fails (or is empty) is absent."""
    today = today or datetime.now(timezone.utc).date()
    start, end = today - timedelta(days=1), today + timedelta(days=days)
    found = {}
    async with httpx.AsyncClient(timeout=25, headers={'User-Agent': 'Mozilla/5.0'}) as client:
        for competition_id in sorted(competition_ids):
            try:
                fixtures = await fetch_competition(client, competition_id, start, end)
            except (httpx.HTTPError, ValueError) as exc:
                logger.warning('UEFA competition %s unavailable: %s', competition_id, exc)
                continue
            if fixtures:
                found[competition_id] = {'fixtures': fixtures, 'from': start, 'to': end}
    return found


def _counterparts(match, fixtures):
    from app.normalizer import teams_compatible
    def side(name, names):
        return any(teams_compatible(name, other) for other in names)
    return [f for f in fixtures if abs((f['kickoff'] - match.kickoff_time).total_seconds()) <= 12 * 3600
            and ((side(match.home_team, f['home']) and side(match.away_team, f['away']))
                 or (side(match.home_team, f['away']) and side(match.away_team, f['home'])))]


def cross_check(matches, official, claims):
    """Apply UEFA's kickoff and age to zerozero fixtures; withhold ones UEFA does not list."""
    stats = {'checked': 0, 'kickoff_corrected': 0, 'withheld': 0, 'ambiguous': 0}
    now = datetime.now(timezone.utc).isoformat()
    for match in matches:
        competition_id = uefa_competition_id(match)
        source = official.get(competition_id)
        if not source or not (match.kickoff_verified and match.classification_verified):
            continue
        if not source['from'] <= match.kickoff_time.date() <= source['to']:
            continue
        stats['checked'] += 1
        url = f'{API}?competitionId={competition_id}'
        found = _counterparts(match, source['fixtures'])
        if not found:
            match.kickoff_verified = False
            stats['withheld'] += 1
            claims.append(dict(source='uefa', source_url=url, fixture_id=match.id, status='uefa_fixture_missing',
                fixture_source=match.kickoff_source_url, checked_at=now))
            continue
        if len(found) > 1:
            stats['ambiguous'] += 1
            continue
        fixture = found[0]
        if abs(fixture['kickoff'] - match.kickoff_time) > KICKOFF_TOLERANCE:
            stats['kickoff_corrected'] += 1
            claims.append(dict(source='uefa', source_url=url, fixture_id=match.id, status='kickoff_corrected',
                uefa_match_id=fixture['id'], previous_kickoff=match.kickoff_time.replace(tzinfo=timezone.utc).isoformat(),
                kickoff=fixture['kickoff'].replace(tzinfo=timezone.utc).isoformat(), checked_at=now))
        match.kickoff_time = fixture['kickoff']
        if fixture['squad'] != match.squad:
            claims.append(dict(source='uefa', source_url=url, fixture_id=match.id, status='squad_corrected',
                uefa_match_id=fixture['id'], previous_squad=match.squad, squad=fixture['squad'], checked_at=now))
            match.squad = fixture['squad']
    logger.info('UEFA cross-check: %s', stats)
    return stats


async def cross_check_uefa(matches, claims):
    matches = list(matches)
    wanted = {cid for cid in map(uefa_competition_id, matches) if cid}
    if not wanted:
        return {}
    return cross_check(matches, await fetch_fixtures(wanted), claims)
