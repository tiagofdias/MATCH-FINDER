"""Fixture kickoff evidence is independent of a channel's broadcast schedule."""
import json
import re
import unicodedata
from datetime import datetime, timezone
from bs4 import BeautifulSoup


SPORTS = {
    'soccer': 'Futebol', 'futebol': 'Futebol',
    'american football': 'Futebol Americano', 'americanfootball': 'Futebol Americano',
    'futsal': 'Futsal', 'basketball': 'Basquetebol', 'basquetebol': 'Basquetebol',
    'handball': 'Andebol', 'andebol': 'Andebol', 'volleyball': 'Voleibol',
    'voleibol': 'Voleibol', 'roller hockey': 'Hóquei', 'rink hockey': 'Hóquei',
    'rollerhockey': 'Hóquei', 'rinkhockey': 'Hóquei',
    'ice hockey': 'Hóquei no Gelo', 'icehockey': 'Hóquei no Gelo',
    'rugby': 'Rugby', 'beach soccer': 'Futebol de Praia',
    'hoquei no gelo': 'Hóquei no Gelo', 'hoquei em patins': 'Hóquei',
    'volei': 'Voleibol', 'futebol de praia': 'Futebol de Praia',
}


def detect_squad(*texts):
    """Age group / squad level named by a competition or title; None means senior or unstated."""
    text = ' '.join(t for t in texts if t)
    text = ''.join(c for c in unicodedata.normalize('NFKD', text) if not unicodedata.combining(c)).lower()
    age = re.search(r'\b(?:sub|u|under)[\s-]?(\d{2})\b', text)
    if age and 13 <= int(age.group(1)) <= 23:
        return f'Sub-{age.group(1)}'
    if 'youth league' in text:
        return 'Sub-19'
    if 'liga revelacao' in text:
        return 'Sub-23'
    return None


def fixture_id_from_url(url):
    """zerozero fixture pages end in /jogo/<slug>/<numeric id>."""
    found = re.search(r'/jogo/[^/?#]+/(\d+)(?:[/?#]|$)', url or '')
    return found.group(1) if found else None


def kickoff_on_url_date(local_kickoff, url):
    """zerozero serves a random date (with that date's UTC offset) in a fixture page's
    structured data, but the Lisbon wall-clock time stays correct. Rebuild the kickoff
    from the date in the URL (/jogo/YYYY-MM-DD-...) plus that time. UTC-aware or None."""
    from zoneinfo import ZoneInfo
    dated = re.search(r'/jogo/(\d{4}-\d{2}-\d{2})-', url or '')
    if not dated or local_kickoff is None:
        return None
    try:
        day = datetime.strptime(dated.group(1), '%Y-%m-%d').date()
    except ValueError:
        return None
    return datetime.combine(day, local_kickoff.time(), ZoneInfo('Europe/Lisbon')).astimezone(timezone.utc)


def extract_fixture_details(html, home, away):
    from app.normalizer import clean_team_name_for_matching
    expected = sorted(map(clean_team_name_for_matching, (home, away)))

    def visit(value):
        if isinstance(value, list):
            for item in value:
                yield from visit(item)
        elif isinstance(value, dict):
            if value.get('@type') == 'SportsEvent':
                yield value
            yield from visit(value.get('@graph', []))

    soup = BeautifulSoup(html, 'html.parser')
    for script in soup.select('script[type="application/ld+json"]'):
        try:
            events = visit(json.loads(script.get_text()))
            for event in events:
                teams = [event.get(k, {}).get('name', '') for k in ('homeTeam', 'awayTeam')]
                if sorted(map(clean_team_name_for_matching, teams)) != expected:
                    continue
                if any(s in event.get('eventStatus', '') for s in ('Cancelled', 'Postponed')):
                    continue
                dt = datetime.fromisoformat(event['startDate'].replace('Z', '+00:00'))
                if dt.tzinfo is not None:
                    raw_sport = unicodedata.normalize('NFKD', str(event.get('sport', '')))
                    sport_key = ''.join(c for c in raw_sport if not unicodedata.combining(c)).strip().lower()
                    sport = SPORTS.get(sport_key)
                    # zerozero scrambles the organizer (and the date) per request;
                    # callers must take the competition from their own listing.
                    competition = (event.get('organizer') or {}).get('name', '')
                    # The page heading ("Sporting [Voleibol Feminino] vs ...") is stable;
                    # the "gender" JSON field sometimes carries a random extra value.
                    genders = set(re.findall(r'"gender"\s*:\s*"(Masculino|Feminino|Misto)"', str(soup)))
                    header = soup.find('h1')
                    heading = header.get_text(' ', strip=True) if header else ''
                    if re.search(r'\[[^\]]*\bFeminin[oa]\]', heading):
                        gender = 'Feminino'
                    elif 'Masculino' in genders:
                        gender = 'Masculino'
                    else:
                        gender = next(iter(genders)) if len(genders) == 1 else None
                    return {'kickoff': dt.astimezone(timezone.utc), 'sport': sport,
                            # Wall-clock time exactly as written on the page (no offset).
                            'local_kickoff': dt.replace(tzinfo=None),
                            'gender': gender, 'competition': competition,
                            'squad': detect_squad(competition),
                            'classification_verified': bool(sport and gender)}
        except (ValueError, KeyError, TypeError, AttributeError):
            continue
    return None


def extract_fixture_kickoff(html, home, away):
    details = extract_fixture_details(html, home, away)
    return details['kickoff'] if details else None
