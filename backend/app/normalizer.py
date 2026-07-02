"""
ONDEBOLA — Normalization & Deduplication Engine.

Handles:
- Team name normalization (strip accents, common variants)
- Match fingerprinting via SHA256 hash
- Channel merging for duplicate matches
"""

import hashlib
import json
import logging
import os
import re
import unicodedata
from datetime import datetime, timedelta, timezone

from app.models import MATCHES, Match

logger = logging.getLogger(__name__)


# --- Team name normalization ---

# Common team name variants in Portuguese football broadcasts
TEAM_ALIASES: dict[str, str] = {
    "SPORTING CP": "SPORTING",
    "SPORTING CLUBE DE PORTUGAL": "SPORTING",
    "SPORT LISBOA E BENFICA": "BENFICA",
    "SL BENFICA": "BENFICA",
    "SLB": "BENFICA",
    "FUTEBOL CLUBE DO PORTO": "FC PORTO",
    "FCP": "FC PORTO",
    "PORTO": "FC PORTO",
    "SPORTING CLUBE DE BRAGA": "SC BRAGA",
    "SP. BRAGA": "SC BRAGA",
    "VITÓRIA SC": "VITÓRIA DE GUIMARÃES",
    "VITÓRIA SPORT CLUBE": "VITÓRIA DE GUIMARÃES",
    # Keeping original names for consistency instead of translation
    "ALEMANHA": "ALEMANHA",
    "FRANÇA": "FRANÇA",
    "ESPANHA": "ESPANHA",
    "HOLANDA": "HOLANDA",
    "INGLATERRA": "INGLATERRA",
    "ITÁLIA": "ITÁLIA",
}


def normalize_team_name(name: str) -> str:
    """
    Normalize a team name for consistent matching.

    Steps:
    1. Strip leading/trailing whitespace
    2. Uppercase
    3. Remove accents (NFD decomposition)
    4. Collapse multiple spaces
    5. Apply known aliases
    """
    if not name:
        return ""

    # Uppercase and strip
    result = name.upper().strip()

    # Remove accents
    nfkd = unicodedata.normalize("NFKD", result)
    result = "".join(c for c in nfkd if not unicodedata.combining(c))

    # Collapse whitespace
    result = re.sub(r"\s+", " ", result).strip()

    # Apply aliases
    return TEAM_ALIASES.get(result, result)


def format_display_name(name: str) -> str:
    """Format team name to Title Case if it is completely in uppercase."""
    if not name:
        return ""
    if name.isupper():
        words = name.split()
        formatted_words = []
        for w in words:
            if w.upper() in ("FC", "SC", "SL", "SLB", "FCP", "SCP"):
                formatted_words.append(w.upper())
            else:
                formatted_words.append(w.capitalize())
        return " ".join(formatted_words)
    return name


def compute_match_hash(home_team: str, away_team: str, kickoff_time: datetime) -> str:
    """
    Compute a unique SHA256 hash for a match based on normalized
    team names and the kickoff date + time.
    """
    home_norm = normalize_team_name(home_team)
    away_norm = normalize_team_name(away_team)
    time_str = kickoff_time.strftime("%Y-%m-%d %H:%M")

    # Sort team names so "A x B" and "B x A" produce the same hash
    teams = sorted([home_norm, away_norm])
    fingerprint = f"{teams[0]}|{teams[1]}|{time_str}"

    return hashlib.sha256(fingerprint.encode("utf-8")).hexdigest()


def parse_teams_from_title(title: str) -> tuple[str, str] | None:
    """
    Try to extract clean team names from a broadcast title.
    Handles complex segments like:
    - "Mundial 2026 - Brasil x Japão - 16-Avos Final (Direto)"
    - "La Liga EA Sports 2025-26 - At. Madrid x Barcelona - Md30"
    - "TRANSMISSÃO OFICIAL: Alemanha x Paraguai EM DIRETO | Mundial FIFA 2026"
    - "Torneio Maurice Revello 2026 - Portugal x Tunísia - Final"
    
    Returns (home_team, away_team) or None if no matchup found.
    """
    if not title:
        return None

    # 1. Check parenthesized block containing x/vs
    parenthesized_match = re.search(r"\(([^)]+?\s+(?:x|vs\.?|versus)\s+[^)]+?)\)", title, re.IGNORECASE)
    if parenthesized_match:
        matchup_segment = parenthesized_match.group(1)
        # Strip stage/phase suffixes from inside the matchup block just in case
        matchup_segment = re.sub(
            r"(?i)\s+(16\s*avos|oitavos|quartos|meias|meia|finais|final|grupo|fase|jornada|eliminatória|eliminatoria|amigável|amigavel|particular).*$",
            "",
            matchup_segment,
        ).strip()
        match = re.search(r"(.+?)\s+(?:x|vs\.?|versus)\s+(.+)$", matchup_segment, re.IGNORECASE)
        if match:
            home = match.group(1).strip().rstrip("-–—: ").strip()
            away = match.group(2).strip().rstrip("-–—: ").strip()
            if len(home) >= 2 and len(away) >= 2:
                return (home, away)

    # 2. Strip trailing metadata block (after | )
    cleaned = re.sub(r"\s*[|].*$", "", title).strip()

    # 2. Strip parenthesized metadata blocks (e.g. (Direto), (Rep), (1/4 Final))
    cleaned = re.sub(r"\s*\([^)]*\)", "", cleaned).strip()

    # 3. Split by common segment delimiters (dash variants or colon)
    segments = re.split(r"\s*[–—:]\s*|\s+-\s+", cleaned)

    # 4. Find the segment that contains " x " or " vs " or " versus "
    matchup_segment = None
    for seg in segments:
        seg_lower = seg.lower()
        if re.search(r"\s+(?:x|vs\.?|versus)\s+", seg_lower):
            matchup_segment = seg
            break

    # If no segment explicitly contains the matchup separator, use the whole cleaned string
    if not matchup_segment:
        matchup_segment = cleaned

    # 5. Strip common status keywords inside the segment
    matchup_segment = re.sub(
        r"(?i)\s+\b(direto|em direto|ao vivo|futebol|jogo|jogos|exclusivo|grátis|gratis|rep)\b",
        "",
        matchup_segment,
    ).strip()

    # 6. Strip common tournament stage / phase suffixes
    matchup_segment = re.sub(
        r"(?i)\s+(16\s*avos|oitavos|quartos|meias|meia|finais|final|grupo|fase|jornada|eliminatória|eliminatoria|amigável|amigavel|particular).*$",
        "",
        matchup_segment,
    ).strip()

    # 7. Try to split by x/vs/versus
    match = re.search(r"(.+?)\s+(?:x|vs\.?|versus)\s+(.+)$", matchup_segment, re.IGNORECASE)
    if match:
        home = match.group(1).strip().rstrip("-–—: ").strip()
        away = match.group(2).strip().rstrip("-–—: ").strip()
        if len(home) >= 2 and len(away) >= 2:
            return (home, away)

    # Fallback for generic World Cup stage matches (e.g. "Mundial 2026 - Oitavos-de-Final")
    title_upper = title.upper()
    if any(kw in title_upper for kw in ["MUNDIAL", "WORLD CUP"]):
        if any(kw in title_upper for kw in ["OITAVOS", "QUARTOS", "MEIAS", "FINAL", "FINAIS", "STAGE", "ROUND"]):
            if not any(kw in title_upper for kw in ["PRÉ-JOGO", "PRE-JOGO", "ANTEVISÃO", "ESTÚDIO", "STUDIO", "DIÁRIO", "DIARIO", "JORNAL", "RESCALDO"]):
                return ("A Definir", "A Definir")

    return None


def get_source_priority(source: str | None) -> int:
    """
    Get time reliability priority of a source.
    Sport TV, RTP, DAZN, and other official EPG guides are high priority (10).
    YouTube/LivemodeTV streams that start early are low priority (1).
    """
    if not source:
        return 0
    src = source.lower()
    if "youtube" in src or "livemode" in src:
        return 1
    return 10


async def _get_source_from_channels(channels: list[str]) -> str:
    """Helper to guess the source type from channel list if original source is missing."""
    for ch in channels:
        ch_upper = ch.upper()
        if "LIVEMODE" in ch_upper:
            return "youtube"
    return "sporttv"


def round_to_next_kickoff(dt: datetime) -> datetime:
    """
    Round an EPG broadcast start time to the actual match kickoff time.
    Football kickoffs in Portugal are scheduled on 15-minute boundaries (00, 15, 30, 45).
    EPG broadcasts usually start 5 to 20 minutes early (e.g. 19:48 or 21:18).
    If the time is already on a 15-minute boundary, we keep it; otherwise we round it UP
    to the next 15-minute boundary.
    """
    minutes = dt.minute
    seconds = dt.second
    total_mins = minutes + (seconds / 60.0)

    if total_mins in (0.0, 15.0, 30.0, 45.0):
        return dt.replace(second=0, microsecond=0)

    if total_mins < 15:
        target_min = 15
        hour_offset = 0
    elif total_mins < 30:
        target_min = 30
        hour_offset = 0
    elif total_mins < 45:
        target_min = 45
        hour_offset = 0
    else:
        target_min = 0
        hour_offset = 1

    new_dt = dt + timedelta(hours=hour_offset)
    return new_dt.replace(minute=target_min, second=0, microsecond=0)


def detect_sport_and_gender(title: str, competition: str | None = None) -> tuple[str, str]:
    """Detect the sport and gender of a match based on its title and competition."""
    title_upper = title.upper() if title else ""
    comp_upper = competition.upper() if competition else ""
    
    # 1. Detect gender (default is Masculino)
    gender = "Masculino"
    fem_keywords = ["FEMININO", "FEMININA", "FEM.", "WOMEN", "WOMEN'S"]
    if any(k in title_upper for k in fem_keywords) or any(k in comp_upper for k in fem_keywords):
        gender = "Feminino"
        
    # 2. Detect sport (default is Futebol)
    sport = "Futebol"
    if "FUTSAL" in title_upper or "FUTSAL" in comp_upper:
        sport = "Futsal"
    elif any(k in title_upper for k in ["BASQUETEBOL", "BASQUETE"]) or any(k in comp_upper for k in ["BASQUETEBOL", "BASQUETE"]):
        sport = "Basquetebol"
    elif "ANDEBOL" in title_upper or "ANDEBOL" in comp_upper:
        sport = "Andebol"
    elif any(k in title_upper for k in ["HÓQUEI", "HOQUEI"]) or any(k in comp_upper for k in ["HÓQUEI", "HOQUEI"]):
        sport = "Hóquei"
    elif any(k in title_upper for k in ["VOLEIBOL", "VOLEI", "VÓLEI"]) or any(k in comp_upper for k in ["VOLEIBOL", "VOLEI", "VÓLEI"]):
        sport = "Voleibol"
    elif any(k in title_upper for k in ["FUTEBOL DE PRAIA", "BEACH SOCCER"]) or any(k in comp_upper for k in ["FUTEBOL DE PRAIA", "BEACH SOCCER"]):
        sport = "Futebol de Praia"
    elif "RUGBY" in title_upper or "RUGBY" in comp_upper:
        sport = "Rugby"
        
    return sport, gender


async def upsert_match(
    session,
    home_team: str,
    away_team: str,
    kickoff_time: datetime,
    channel: str,
    competition: str | None = None,
    source: str | None = None,
    sport: str = "Futebol",
    gender: str = "Masculino",
    stream_url: str | None = None,
    description: str | None = None,
) -> Match | None:
    """
    Insert a match or merge the channel into an existing record.
    """
    # Format display names to avoid completely uppercase strings
    home_team = format_display_name(home_team)
    away_team = format_display_name(away_team)
    competition = normalize_competition_name(competition)

    # Convert kickoff_time to offset-naive UTC if it is offset-aware
    if kickoff_time.tzinfo is not None:
        kickoff_time = kickoff_time.astimezone(timezone.utc).replace(tzinfo=None)

    # Adjust early broadcast times to actual kickoff times
    kickoff_time = round_to_next_kickoff(kickoff_time)

    # If the match belongs to the World Cup and has unresolved teams, try to resolve them using the FIFA calendar
    is_world_cup = competition and ("mundial" in competition.lower() or "world cup" in competition.lower())
    if is_world_cup and (is_unresolved_team(home_team) or is_unresolved_team(away_team)):
        calendar = get_fifa_calendar()
        if calendar:
            target_date_str = kickoff_time.strftime("%Y-%m-%dT%H:%M:%SZ")
            for m in calendar:
                if m.get("Date") == target_date_str:
                    home_data = m.get("Home") or {}
                    away_data = m.get("Away") or {}
                    fifa_home_list = home_data.get("TeamName", [])
                    fifa_away_list = away_data.get("TeamName", [])
                    if fifa_home_list and fifa_away_list:
                        fifa_home = fifa_home_list[0].get("Description")
                        fifa_away = fifa_away_list[0].get("Description")
                        if fifa_home and fifa_away and not is_unresolved_team(fifa_home) and not is_unresolved_team(fifa_away):
                            home_team = format_display_name(fifa_home)
                            away_team = format_display_name(fifa_away)
                            logger.info(f"Resolved placeholder teams to {home_team} vs {away_team} using FIFA calendar kickoff time {target_date_str}")
                            break

    # Discard matches with undecided opponents / placeholders
    if is_unresolved_team(home_team) or is_unresolved_team(away_team):
        return None
    existing = None
    h_norm = normalize_team_name(home_team)
    a_norm = normalize_team_name(away_team)

    # Search in-memory matches for same day + same/partial teams
    for m in MATCHES.values():
        if m.sport != sport or m.gender != gender:
            continue

        if m.kickoff_time.date() == kickoff_time.date():
            m_h_norm = normalize_team_name(m.home_team)
            m_a_norm = normalize_team_name(m.away_team)

            # Scenario 1: Exact matchup match
            if {h_norm, a_norm} == {m_h_norm, m_a_norm}:
                time_diff = abs((m.kickoff_time - kickoff_time).total_seconds())
                if time_diff <= 2 * 60 * 60:  # Allow up to 2h difference (EPG start difference)
                    existing = m
                    break

            # Scenario 2: Smart merge for placeholder team names (e.g. "Bélgica vs Senegal" & "Bélgica vs A Definir")
            h_unres = is_unresolved_team(home_team)
            a_unres = is_unresolved_team(away_team)
            m_h_unres = is_unresolved_team(m.home_team)
            m_a_unres = is_unresolved_team(m.away_team)

            shared_teams = {h_norm, a_norm} & {m_h_norm, m_a_norm}
            shared_resolved = {t for t in shared_teams if not is_unresolved_team(t)}

            if len(shared_resolved) >= 1:
                # If one of the comparisons has an unresolved placeholder
                if (h_unres or a_unres) or (m_h_unres or m_a_unres):
                    time_diff = abs((m.kickoff_time - kickoff_time).total_seconds())
                    if time_diff <= 2 * 60 * 60:
                        existing = m
                        # Update placeholder team with the actual resolved team name
                        if m_h_unres and not h_unres:
                            m.home_team = home_team
                        if m_a_unres and not a_unres:
                            m.away_team = away_team
                        break

    if existing:
        # Merge channel
        existing.add_channel(channel)
        
        # Overwrite kickoff_time if new source is more reliable
        existing_src = existing.source or await _get_source_from_channels(existing.channels)
        if get_source_priority(source) > get_source_priority(existing_src):
            logger.info(
                f"Updating kickoff time for {home_team} vs {away_team} "
                f"from {existing.kickoff_time} to {kickoff_time} "
                f"(source: {source} overrides {existing_src})"
            )
            existing.kickoff_time = kickoff_time
            existing.source = source
            
        # Update competition if we didn't have one
        if not existing.competition and competition:
            existing.competition = competition

        # Update stream_url if provided
        if stream_url:
            existing.stream_url = stream_url

        # Enrich match details (stadium, scores, and status) from API
        enrich_match_from_api(existing, competition, description)

        existing.updated_at = datetime.utcnow()
        return existing
    else:
        # Create new match with a unique hash (which now includes hour/minute)
        match_hash = compute_match_hash(home_team, away_team, kickoff_time)
        match = Match(
            home_team=home_team,
            away_team=away_team,
            kickoff_time=kickoff_time,
            channels=[channel],
            competition=competition,
            status="scheduled",
            source=source,
            match_hash=match_hash,
            sport=sport,
            gender=gender,
            stream_url=stream_url,
        )
        enrich_match_from_api(match, competition, description)
        MATCHES[match_hash] = match
        return match


def normalize_competition_name(name: str | None) -> str | None:
    """Standardize competition tournament name variations (e.g. World Cup, UEFA Euro, etc.)."""
    if not name:
        return None

    cleaned = " ".join(name.split()).strip()
    lower = cleaned.lower()

    # Mundial / World Cup
    if "mundial" in lower or "world cup" in lower:
        year_match = re.search(r"\b(20\d{2})\b", lower)
        if year_match:
            year = year_match.group(1)
            if "sub-17" in lower or "sub - 17" in lower or "u17" in lower:
                return f"Mundial Sub-17 {year}"
            if "sub-20" in lower or "sub - 20" in lower or "u20" in lower:
                return f"Mundial Sub-20 {year}"
            return f"Mundial {year}"

    # UEFA Euro / Euros
    if "euro" in lower or "campeonato da europa" in lower or "campeonato de europa" in lower:
        year_match = re.search(r"\b(20\d{2})\b", lower)
        year = year_match.group(1) if year_match else ""
        suffix = f" {year}" if year else ""
        if "sub-19" in lower or "sub - 19" in lower or "u19" in lower:
            return f"UEFA Euro Sub-19{suffix}"
        if "sub-21" in lower or "sub - 21" in lower or "u21" in lower:
            return f"UEFA Euro Sub-21{suffix}"
        if "sub-17" in lower or "sub - 17" in lower or "u17" in lower:
            return f"UEFA Euro Sub-17{suffix}"
        return f"UEFA Euro{suffix}"

    # World Rugby
    if "world rugby" in lower:
        year_match = re.search(r"\b(20\d{2})\b", lower)
        year = year_match.group(1) if year_match else ""
        suffix = f" {year}" if year else ""
        if "u20" in lower or "sub-20" in lower:
            return f"World Rugby U20 Trophy{suffix}"
        return f"World Rugby Trophy{suffix}"

    # Liga Portugal / Portuguese League
    if "liga portugal" in lower:
        if "2" in lower or "sabseg" in lower:
            return "Liga Portugal 2"
        return "Liga Portugal"

    return cleaned


def is_unresolved_team(name: str) -> bool:
    """Check if team name is an unresolved placeholder (e.g. 'A Definir', 'TBD', etc.)."""
    lower = name.lower()
    placeholders = [
        "definir", "confirmar", "tbd", "vencedor", "perdedor",
        "vencedora", "perdedora", "winner", "loser", "to be decided",
        "grupo", "group", "a decidir", "por decidir", "designar",
        "adversario", "adversário"
    ]
    return any(p in lower for p in placeholders)


# --- Universal Stadium Resolver ---
import urllib.request

_FIFA_CALENDAR_CACHE = None

def get_fifa_calendar() -> list:
    global _FIFA_CALENDAR_CACHE
    if _FIFA_CALENDAR_CACHE is not None:
        return _FIFA_CALENDAR_CACHE
    try:
        logger.info("Normalizer: Fetching FIFA World Cup 2026 calendar matches...")
        url = "https://api.fifa.com/api/v3/calendar/matches?idSeason=285023&language=en&count=200"
        req = urllib.request.Request(url, headers={"User-Agent": "Mozilla/5.0"})
        with urllib.request.urlopen(req, timeout=5) as response:
            data = json.loads(response.read().decode("utf-8"))
            _FIFA_CALENDAR_CACHE = data.get("Results", [])
            logger.info(f"Normalizer: Cached {len(_FIFA_CALENDAR_CACHE)} FIFA matches.")
    except Exception as e:
        logger.error(f"Normalizer: Failed to fetch FIFA calendar: {e}")
        _FIFA_CALENDAR_CACHE = []
    return _FIFA_CALENDAR_CACHE


TEAM_MAP_PT_TO_EN = {
    "inglaterra": "england",
    "rd do congo": "congo dr",
    "congo dr": "congo dr",
    "dinamarca": "denmark",
    "espanha": "spain",
    "bélgica": "belgium",
    "belgica": "belgium",
    "senegal": "senegal",
    "portugal": "portugal",
    "croácia": "croatia",
    "croacia": "croatia",
    "suíça": "switzerland",
    "suica": "switzerland",
    "argélia": "algeria",
    "argelia": "algeria",
    "austrália": "australia",
    "australia": "australia",
    "egito": "egypt",
    "eua": "usa",
    "bósnia-herzegovina": "bosnia and herzegovina",
    "bosnia-herzegovina": "bosnia and herzegovina",
    "itália": "italy",
    "italia": "italy",
    "méxico": "mexico",
    "mexico": "mexico",
    "áfrica do sul": "south africa",
    "africa do sul": "south africa",
    "brasil": "brazil",
    "marrocos": "morocco",
    "colômbia": "colombia",
    "colombia": "colombia",
    "canadá": "canada",
    "canada": "canada",
    "gana": "ghana",
    "frança": "france",
    "franca": "france",
    "japão": "japan",
    "japao": "japan",
    "alemanha": "germany",
    "equador": "ecuador",
    "haiti": "haiti",
    "iraque": "iraq",
    "jordânia": "jordan",
    "jordania": "jordan",
    "catar": "qatar",
    "qatar": "qatar",
    "suécia": "sweden",
    "suecia": "sweden",
    "tunísia": "tunisia",
    "tunisia": "tunisia",
    "turquia": "türkiye",
    "uruguai": "uruguay",
    "usbequistão": "uzbekistan",
    "uzbequistao": "uzbekistan",
    "coreia do sul": "korea republic",
    "estados unidos": "usa",
    "holanda": "netherlands",
    "países baixos": "netherlands",
    "paises baixos": "netherlands",
    "nova zelândia": "new zealand",
    "nova zelandia": "new zealand",
    "panamá": "panama",
    "panama": "panama",
    "paraguai": "paraguay",
    "arábia saudita": "saudi arabia",
    "arabia saudita": "saudi arabia",
    "escócia": "scotland",
    "escocia": "scotland",
    "áustria": "austria",
    "austria": "austria",
    "chéquia": "czechia",
    "república checa": "czechia",
    "costa do marfim": "côte d'ivoire",
    "curaçau": "curaçao"
}

def clean_team_name_for_matching(name: str) -> str:
    n = name.lower().strip()
    n = re.sub(r"\s+", " ", n)
    return TEAM_MAP_PT_TO_EN.get(n, n)


# --- API-Football Client ---
API_KEY = "f3f371573f358a71c5f6b4dd54b1f07b"
API_HOST = "v3.football.api-sports.io"

_API_FOOTBALL_FIXTURES_CACHE = {}

COUNTRY_MAP = {
    "belgica": "belgium",
    "alemanha": "germany",
    "espanha": "spain",
    "eua": "usa",
    "bosnia-herzegovina": "bosnia and herzegovina",
    "bosnia herzegovina": "bosnia and herzegovina",
    "bosnia e herzegovina": "bosnia and herzegovina",
    "franca": "france",
    "suica": "switzerland",
    "italia": "italy",
    "croacia": "croatia",
    "turquia": "turkey",
    "escocia": "scotland",
    "grecia": "greece",
    "republica checa": "czech republic",
    "servia": "serbia",
    "polonia": "poland",
    "holanda": "netherlands",
    "paises baixos": "netherlands",
    "austria": "austria",
    "dinamarca": "denmark",
    "inglaterra": "england",
    "marrocos": "morocco",
    "argelia": "algeria",
    "egito": "egypt",
    "rd do congo": "congo dr",
    "congo dr": "congo dr",
    "argentina": "argentina",
    "brasil": "brazil",
    "japao": "japan",
    "australia": "australia",
}

def fetch_api_football_fixtures(date_str: str) -> list:
    global _API_FOOTBALL_FIXTURES_CACHE
    if date_str in _API_FOOTBALL_FIXTURES_CACHE:
        return _API_FOOTBALL_FIXTURES_CACHE[date_str]
        
    try:
        logger.info(f"Normalizer: Fetching API-Football fixtures for {date_str}...")
        url = f"https://{API_HOST}/fixtures?date={date_str}"
        req = urllib.request.Request(url)
        req.add_header("x-rapidapi-key", API_KEY)
        req.add_header("x-apisports-key", API_KEY)
        req.add_header("User-Agent", "Mozilla/5.0")
        
        with urllib.request.urlopen(req, timeout=8) as response:
            res_data = response.read().decode("utf-8")
            data = json.loads(res_data)
            
            errors = data.get("errors")
            if errors:
                logger.error(f"Normalizer: API-Football returned errors: {errors}")
                return []
                
            fixtures = data.get("response", [])
            _API_FOOTBALL_FIXTURES_CACHE[date_str] = fixtures
            logger.info(f"Normalizer: Cached {len(fixtures)} fixtures from API-Football for {date_str}.")
            return fixtures
    except Exception as e:
        logger.error(f"Normalizer: Failed to fetch API-Football fixtures for {date_str}: {e}")
        return []

def normalize_team_for_api(name: str) -> str:
    n = name.lower().strip()
    n = re.sub(r"\s+", " ", n)
    nfkd = unicodedata.normalize("NFKD", n)
    n = "".join(c for c in nfkd if not unicodedata.combining(c))
    n = re.sub(r"\b(fc|sc|sl|slb|fcp|scp|cf|rc|ud|cd|sd|real|athletic|atlético|atletico|de|do|da|e)\b", "", n)
    n = re.sub(r"\s+", " ", n).strip()
    return n

def get_clean_name(name: str) -> str:
    norm = normalize_team_for_api(name)
    return COUNTRY_MAP.get(norm, norm)

def match_teams_api(scraped_home: str, scraped_away: str, api_home: str, api_away: str) -> bool:
    sh = get_clean_name(scraped_home)
    sa = get_clean_name(scraped_away)
    ah = get_clean_name(api_home)
    aa = get_clean_name(api_away)
    
    if (sh == ah and sa == aa) or (ah == sh and aa == sa):
        return True
    if (sh in ah or ah in sh) and (sa in aa or aa in sa):
        return True
    return False

def enrich_match_from_api(match: Match, competition: str | None = None, description: str | None = None):
    # 1. API-Football query (using Provided x-apisports-key)
    if match.kickoff_time:
        date_str = match.kickoff_time.strftime("%Y-%m-%d")
        fixtures = fetch_api_football_fixtures(date_str)
        for f in fixtures:
            teams_data = f.get("teams") or {}
            home_data = teams_data.get("home") or {}
            away_data = teams_data.get("away") or {}
            api_home = home_data.get("name")
            api_away = away_data.get("name")
            
            fixture_data = f.get("fixture") or {}
            venue_data = fixture_data.get("venue") or {}
            venue = venue_data.get("name")
            
            if api_home and api_away:
                if match_teams_api(match.home_team, match.away_team, api_home, api_away):
                    # Set stadium
                    if venue:
                        match.stadium = venue
                    break

    # 2. Fallback: FIFA tournament calendar API lookup for World Cup 2026 matches (only for stadium)
    if not getattr(match, "stadium", None) and competition and ("mundial" in competition.lower() or "world cup" in competition.lower()):
        calendar = get_fifa_calendar()
        if calendar:
            home_clean = clean_team_name_for_matching(match.home_team)
            away_clean = clean_team_name_for_matching(match.away_team)
            for m in calendar:
                home_data = m.get("Home") or {}
                away_data = m.get("Away") or {}
                fifa_home_list = home_data.get("TeamName", [])
                fifa_away_list = away_data.get("TeamName", [])
                if not fifa_home_list or not fifa_away_list:
                    continue
                fifa_home = fifa_home_list[0].get("Description", "").lower()
                fifa_away = fifa_away_list[0].get("Description", "").lower()
                if (fifa_home == home_clean and fifa_away == away_clean) or (fifa_home == away_clean and fifa_away == home_clean):
                    stadium_data = m.get("Stadium") or {}
                    stadium_names = stadium_data.get("Name", [])
                    if stadium_names:
                        match.stadium = stadium_names[0].get("Description")
                        break
