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
import urllib.request
import urllib.parse
import xml.etree.ElementTree as ET
import httpx
import zoneinfo
from datetime import datetime, timedelta, timezone

from app.models import MATCHES, Match
from app.config import settings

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
    "EUA": "ESTADOS UNIDOS",
    "E.U.A.": "ESTADOS UNIDOS",
    "USA": "ESTADOS UNIDOS",
    "CR FLAMENGO": "FLAMENGO",
    "C. R. FLAMENGO": "FLAMENGO",
    "C.R. FLAMENGO": "FLAMENGO",
    "AT. MADRID": "ATLETICO MADRID",
    "ATLETICO DE MADRID": "ATLETICO MADRID",
    "REAL MADRID CF": "REAL MADRID",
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


STANDARDIZED_DISPLAY_NAMES: dict[str, str] = {
    "SPORTING": "Sporting",
    "BENFICA": "Benfica",
    "FC PORTO": "FC Porto",
    "SC BRAGA": "SC Braga",
    "VITÓRIA DE GUIMARÃES": "Vitória de Guimarães",
    "ESTADOS UNIDOS": "Estados Unidos",
    "ALEMANHA": "Alemanha",
    "FRANÇA": "França",
    "ESPANHA": "Espanha",
    "HOLANDA": "Holanda",
    "INGLATERRA": "Inglaterra",
    "ITÁLIA": "Itália",
}


def format_display_name(name: str) -> str:
    """Format team name to Title Case if it is completely in uppercase or standardizes known teams."""
    if not name:
        return ""

    # Check if there is a standardized display name
    normalized = normalize_team_name(name)
    if normalized in STANDARDIZED_DISPLAY_NAMES:
        return STANDARDIZED_DISPLAY_NAMES[normalized]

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


EPG_CHANNELS: set[str] = {
    "Benfica TV",
    "DAZN 1", "DAZN 2", "DAZN 3", "DAZN 4", "DAZN 5", "DAZN 6",
    "RTP 1", "RTP 2", "RTP 3", "RTP",
    "SIC", "TVI", "V+ TVI", "Canal 11",
    "SPORT TV 1", "SPORT TV 2", "SPORT TV 3", "SPORT TV 4", "SPORT TV 5", "SPORT TV 6", "SPORT TV 7", "SPORT TV+"
}


def normalize_channel_name(channel: str) -> str:
    """
    Normalize a television channel name to standardize names and prevent duplicates
    (e.g., 'RTP1' vs 'RTP 1', 'SPORTTV1' vs 'SPORT TV 1').
    """
    if not channel:
        return ""
        
    u = channel.upper().strip()
    
    # 1. Normalize RTP channels
    if u in ["RTP1", "RTP 1", "RTP-1"]:
        return "RTP 1"
    if u in ["RTP2", "RTP 2", "RTP-2"]:
        return "RTP 2"
    if u in ["RTP3", "RTP 3", "RTP-3"]:
        return "RTP 3"
    if u in ["RTP MEMORIA", "RTP MEMÓRIA"]:
        return "RTP Memória"
    if u in ["RTP AÇORES", "RTP ACORES"]:
        return "RTP Açores"
    if u in ["RTP MADEIRA"]:
        return "RTP Madeira"
    if u in ["RTP INTERNACIONAL", "RTP INTER"]:
        return "RTP Internacional"

    # 2. Normalize SIC channels
    if u in ["SIC"]:
        return "SIC"
    if u in ["SIC NOTICIAS", "SIC NOTÍCIAS"]:
        return "SIC Notícias"
    if u in ["SIC RADICAL"]:
        return "SIC Radical"
    if u in ["SIC K"]:
        return "SIC K"
    if u in ["SIC CARAS"]:
        return "SIC Caras"

    # 3. Normalize TVI channels
    if u in ["TVI"]:
        return "TVI"
    if u in ["TVI FICCAO", "TVI FICÇÃO"]:
        return "TVI Ficção"
    if u in ["V+ TVI", "V+", "V+TVI", "VPLUSTVI"]:
        return "V+ TVI"

    # 4. Normalize Sport TV channels
    # e.g., 'SPORTTV1' -> 'SPORT TV 1', 'SPORT TV 1' -> 'SPORT TV 1'
    sport_tv_match = re.match(r"^SPORT\s*TV\s*(\d|\+)?$", u)
    if sport_tv_match:
        suffix = sport_tv_match.group(1) or ""
        return f"SPORT TV {suffix}".strip()

    # 5. Normalize Eleven / DAZN channels
    if u in ["DAZN", "DAZN ONLINE", "DAZN-ONLINE"]:
        return "DAZN Online"
    if u in ["DAZN1", "DAZN 1", "ELEVEN 1", "ELEVEN SPORTS 1"]:
        return "DAZN 1"
    if u in ["DAZN2", "DAZN 2", "ELEVEN 2", "ELEVEN SPORTS 2"]:
        return "DAZN 2"
    if u in ["DAZN3", "DAZN 3", "ELEVEN 3", "ELEVEN SPORTS 3"]:
        return "DAZN 3"
    if u in ["DAZN4", "DAZN 4", "ELEVEN 4", "ELEVEN SPORTS 4"]:
        return "DAZN 4"
    if u in ["DAZN5", "DAZN 5", "ELEVEN 5", "ELEVEN SPORTS 5"]:
        return "DAZN 5"
    if u in ["DAZN6", "DAZN 6", "ELEVEN 6", "ELEVEN SPORTS 6"]:
        return "DAZN 6"

    # 6. Normalize BTV
    if u in ["BTV", "BENFICA TV", "BENFICATV"]:
        return "Benfica TV"

    # 7. Normalize Canal 11
    if u in ["CANAL 11", "CANAL11"]:
        return "Canal 11"

    # 8. Normalize Sporting TV
    if u in ["SPORTING TV", "SPORTINGTV"]:
        return "Sporting TV"

    # 9. Normalize LivemodeTV
    if "LIVEMODE" in u:
        return "LivemodeTV"

    # Default: Return capitalized words if unknown
    return channel.strip()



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

    # Fallback for generic tournament stage matches (e.g. "Mundial 2026 - Oitavos-de-Final", "World Rugby U20 Trophy 2026 - Meia-Final")
    title_upper = title.upper()
    if any(kw in title_upper for kw in ["MUNDIAL", "WORLD CUP", "CAMPEONATO DO MUNDO", "FIFA", "OITAVOS DE FINAL", "16-AVOS", "16 AVOS", "OITAVOS-DE-FINAL", "QUARTOS-DE-FINAL", "MEIAS-FINAIS", "MEIA-FINAL", "FINAL", "FINAIS"]):
        if any(kw in title_upper for kw in ["OITAVOS", "QUARTOS", "MEIAS", "FINAL", "FINAIS", "STAGE", "ROUND", "MEIA-FINAL", "MEIAS-FINAIS", "SEMIFINAL", "SEMI-FINAL"]):
            if not any(kw in title_upper for kw in ["PRÉ-JOGO", "PRE-JOGO", "ANTEVISÃO", "ESTÚDIO", "STUDIO", "DIÁRIO", "DIARIO", "JORNAL", "RESCALDO"]):
                return ("A Definir", "A Definir")

    return None


def get_source_priority(source: str | None) -> int:
    """
    Get time reliability priority of a source.
    EPGs (xmltv, loaded) are top priority (10).
    ZeroZero, YouTube, and Livemode are middle priority (5).
    News is lowest priority (1).
    """
    if not source:
        return 0
    src = source.lower()
    if src in ("xmltv", "loaded"):
        return 10
    if src in ("zerozero", "youtube", "livemode"):
        return 5
    return 1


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
    elif any(k in title_upper for k in ["UFC", "MMA", "MCGREGOR", "HOLLOWAY"]) or any(k in comp_upper for k in ["UFC", "MMA"]):
        sport = "UFC"
    elif any(k in title_upper for k in ["E-SPORTS", "ESPORTS", "CS:GO", "COUNTER-STRIKE", "LEAGUE OF LEGENDS", "VALORANT", "EAFC"]) or any(k in comp_upper for k in ["E-SPORTS", "ESPORTS", "CS:GO", "COUNTER-STRIKE", "LEAGUE OF LEGENDS", "VALORANT", "EAFC"]):
        sport = "E-Sports"
        
    return sport, gender


def levenshtein_distance(s1: str, s2: str) -> int:
    if len(s1) < len(s2):
        return levenshtein_distance(s2, s1)
    if len(s2) == 0:
        return len(s1)
    previous_row = range(len(s2) + 1)
    for i, c1 in enumerate(s1):
        current_row = [i + 1]
        for j, c2 in enumerate(s2):
            insertions = previous_row[j + 1] + 1
            deletions = current_row[j] + 1
            substitutions = previous_row[j] + (c1 != c2)
            current_row.append(min(insertions, deletions, substitutions))
        previous_row = current_row
    return previous_row[-1]


def are_teams_similar(t1: str, t2: str) -> bool:
    """Check if two team names are identical or highly similar (handles typos and abbreviations)."""
    t1_clean = clean_team_name_for_matching(t1)
    t2_clean = clean_team_name_for_matching(t2)
    if t1_clean == t2_clean:
        return True
    # If one is substring of another and length is at least 4 (e.g. 'Villarrea' in 'Villarreal')
    if len(t1_clean) >= 4 and len(t2_clean) >= 4:
        if t1_clean in t2_clean or t2_clean in t1_clean:
            return True
    # Levenshtein distance check:
    dist = levenshtein_distance(t1_clean, t2_clean)
    max_len = max(len(t1_clean), len(t2_clean))
    if max_len >= 5 and dist <= 1:
        return True
    if max_len >= 10 and dist <= 2:
        return True
    return False


async def resolve_placeholder_with_gemini(competition: str, channel: str, kickoff_time: datetime) -> tuple[str, str] | None:
    """
    Resolve unresolved placeholder matchups by querying Google News for the competition
    and using Gemini to extract the correct home/away teams.
    """
    import urllib.request
    import urllib.parse
    import xml.etree.ElementTree as ET
    import httpx
    import json
    import zoneinfo
    
    # 1. Search Google News RSS for the competition or daily TV guide articles
    query = f'"{competition}" OR "hoje pode ver em direto"'
    encoded_query = urllib.parse.quote(query)
    rss_url = f"https://news.google.com/rss/search?q={encoded_query}&hl=pt-PT&gl=PT&ceid=PT:pt"
    
    logger.info(f"RAG Resolver: Searching news RSS for placeholder: {rss_url}")
    req = urllib.request.Request(
        rss_url,
        headers={'User-Agent': 'Mozilla/5.0'}
    )
    
    try:
        import asyncio
        loop = asyncio.get_event_loop()
        xml_data = await loop.run_in_executor(
            None,
            lambda: urllib.request.urlopen(req, timeout=8).read()
        )
        root = ET.fromstring(xml_data)
        items = root.findall('.//item')
    except Exception as e:
        logger.warning(f"RAG Resolver: Failed to fetch RSS feed: {e}")
        return None

    if not items:
        return None

    articles = []
    seen_links = set()
    
    try:
        from googlenewsdecoder import gnewsdecoder
    except ImportError:
        gnewsdecoder = None

    for item in items[:15]:
        title = item.find('title').text if item.find('title') is not None else ""
        link = item.find('link').text if item.find('link') is not None else ""
        desc = item.find('description').text if item.find('description') is not None else ""
        
        if link in seen_links:
            continue
        seen_links.add(link)
        
        try:
            from bs4 import BeautifulSoup
            soup = BeautifulSoup(desc, "html.parser")
            desc = soup.get_text()
        except ImportError:
            pass
            
        # Check if it's a daily guide article to extract full listings
        is_guide = any(k in title.lower() for k in ["hoje pode ver em direto", "jogos na tv", "jogos de hoje"])
        body_text = ""
        if is_guide and gnewsdecoder:
            try:
                decoded = gnewsdecoder(link)
                if decoded.get("status"):
                    decoded_url = decoded["decoded_url"]
                    async with httpx.AsyncClient(timeout=8) as client:
                        res = await client.get(
                            decoded_url,
                            headers={'User-Agent': 'Mozilla/5.0'}
                        )
                        if res.status_code == 200:
                            page_soup = BeautifulSoup(res.text, "html.parser")
                            for tag in page_soup(["script", "style", "header", "footer", "nav"]):
                                tag.decompose()
                            body_text = ' '.join([p.get_text().strip() for p in page_soup.find_all(['p', 'span', 'li', 'h1', 'h2', 'h3']) if p.get_text().strip()])
                            body_text = body_text[:1500]
            except Exception as ce:
                logger.debug(f"RAG Resolver: Failed to deep crawl article: {ce}")

        articles.append({
            "title": title,
            "snippet": body_text or desc[:500]
        })

    articles_context = ""
    for idx, art in enumerate(articles[:6]):
        articles_context += f"Article [{idx+1}]: {art['title']}\nSnippet: {art['snippet']}\n\n"

    lisbon_tz = zoneinfo.ZoneInfo("Europe/Lisbon")
    kickoff_local = kickoff_time.replace(tzinfo=timezone.utc).astimezone(lisbon_tz)
    local_time_str = kickoff_local.strftime("%H:%M")
    local_date_str = kickoff_local.strftime("%Y-%m-%d")

    prompt = f"""You are a sports television scheduling resolver.
Your task is to identify the actual teams playing in a match based on the provided news articles and search snippets.

Target Match details:
- Competition: {competition}
- Channel: {channel}
- Date: {local_date_str} (yyyy-mm-dd)
- Lisbon local Kickoff Time: {local_time_str} (24-hour format)

Analyze the articles below and find the specific matchup (home team and away team) scheduled for this exact date, time (or closest time, matching the channel and competition).
Note: Match times in Portuguese newspaper listings (like A Bola, Record) are in local Lisbon time.

Articles:
{articles_context}

Output MUST be a single JSON object containing:
- "home_team": The resolved Home Team name (Title Case, normalized, e.g. "França", "Benfica")
- "away_team": The resolved Away Team name (Title Case, normalized, e.g. "Nova Zelândia", "Villarreal")

If you cannot find the exact matchup, return null.
Do not write any markdown code blocks, return only raw JSON.
"""

    gemini_url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key={settings.GEMINI_API_KEY}"
    payload = {
        "contents": [{
            "parts": [{
                "text": prompt
            }]
        }],
        "generationConfig": {
            "responseMimeType": "application/json",
            "temperature": 0.1
        }
    }

    try:
        async with httpx.AsyncClient() as client:
            res = await client.post(gemini_url, json=payload, timeout=15)
            if res.status_code == 200:
                res_json = res.json()
                candidates = res_json.get("candidates", [])
                if candidates:
                    text = candidates[0].get("content", {}).get("parts", [{}])[0].get("text", "").strip()
                    if text:
                        data = json.loads(text)
                        home = data.get("home_team")
                        away = data.get("away_team")
                        if home and away:
                            logger.info(f"RAG Resolver: Resolved placeholder {competition} at {local_time_str} to {home} vs {away}")
                            return home, away
    except Exception as e:
        logger.warning(f"RAG Resolver: Gemini API call failed: {e}")

    return None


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
    is_world_cup = competition and any(kw in competition.lower() for kw in ["mundial", "world cup", "campeonato do mundo", "fifa"])
    if is_world_cup and (is_unresolved_team(home_team) or is_unresolved_team(away_team)):
        # Skip placeholder resolution for generalist channels (RTP, SIC, TVI) since they only broadcast
        # a subset of matches and generic EPG placeholders would cause false positives.
        ch_upper = channel.upper()
        is_generalist = any(g in ch_upper for g in ["RTP", "SIC", "TVI"])
        if not is_generalist:
            calendar = get_fifa_calendar()
            if calendar:
                target_date_str = kickoff_time.strftime("%Y-%m-%dT%H:%M:%SZ")
                candidates = []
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
                                candidates.append((fifa_home, fifa_away))

                if len(candidates) == 1:
                    fifa_home, fifa_away = candidates[0]
                    fifa_home_pt = TEAM_MAP_EN_TO_PT.get(fifa_home.lower(), fifa_home)
                    fifa_away_pt = TEAM_MAP_EN_TO_PT.get(fifa_away.lower(), fifa_away)
                    home_team = format_display_name(fifa_home_pt)
                    away_team = format_display_name(fifa_away_pt)
                    logger.info(f"Resolved placeholder teams to {home_team} vs {away_team} using FIFA calendar kickoff time {target_date_str}")
                elif len(candidates) > 1:
                    logger.warning(
                        f"Ambiguous placeholder resolution for {target_date_str}: "
                        f"{len(candidates)} simultaneous FIFA matches scheduled. Leaving as unresolved placeholder."
                    )

    # General placeholder resolution using Gemini (RAG over Google News) if enabled and teams are still unresolved
    if (is_unresolved_team(home_team) or is_unresolved_team(away_team)) and settings.gemini_enabled:
        resolved = await resolve_placeholder_with_gemini(competition or sport, channel, kickoff_time)
        if resolved:
            home_team, away_team = resolved

    # Discard matches with undecided opponents / placeholders
    if is_unresolved_team(home_team) or is_unresolved_team(away_team):
        return None
    existing = None
    h_clean = clean_team_name_for_matching(home_team)
    a_clean = clean_team_name_for_matching(away_team)

    # Search in-memory matches for same/partial teams within 3 hours (to support early stream starts)
    for m in MATCHES.values():
        if m.sport != sport or m.gender != gender:
            continue

        time_diff = abs((m.kickoff_time - kickoff_time).total_seconds())
        if time_diff <= 3 * 60 * 60:
            m_h_clean = clean_team_name_for_matching(m.home_team)
            m_a_clean = clean_team_name_for_matching(m.away_team)

            # Scenario 1: Exact matchup match
            if {h_clean, a_clean} == {m_h_clean, m_a_clean}:
                existing = m
                break

            # Scenario 2: Smart merge for placeholder team names (e.g. "Bélgica vs Senegal" & "Bélgica vs A Definir")
            h_unres = is_unresolved_team(home_team)
            a_unres = is_unresolved_team(away_team)
            m_h_unres = is_unresolved_team(m.home_team)
            m_a_unres = is_unresolved_team(m.away_team)

            shared_teams = {h_clean, a_clean} & {m_h_clean, m_a_clean}
            shared_resolved = {t for t in shared_teams if not is_unresolved_team(t)}

            if len(shared_resolved) >= 1:
                # If one of the comparisons has an unresolved placeholder
                if (h_unres or a_unres) or (m_h_unres or m_a_unres):
                    existing = m
                    # Update placeholder team with the actual resolved team name
                    if m_h_unres and not h_unres:
                        m.home_team = home_team
                    if m_a_unres and not a_unres:
                        m.away_team = away_team
                    break

            # Scenario 3: Fuzzy matchup match (handles typos, abbreviations, spelling differences like Villarreal vs Villarrea)
            h_sim_1 = are_teams_similar(h_clean, m_h_clean)
            a_sim_1 = are_teams_similar(a_clean, m_a_clean)
            h_sim_2 = are_teams_similar(h_clean, m_a_clean)
            a_sim_2 = are_teams_similar(a_clean, m_h_clean)
            
            if (h_sim_1 and a_sim_1) or (h_sim_2 and a_sim_2):
                existing = m
                # Update existing match team name to the longer/correct one
                if len(home_team) > len(existing.home_team):
                    existing.home_team = home_team
                if len(away_team) > len(existing.away_team):
                    existing.away_team = away_team
                break

    if existing:
        # Overwrite kickoff_time if the new source provides the actual kickoff,
        # or if the new time is later (since earlier times in TV feeds are usually pre-match shows).
        existing_src = existing.source or await _get_source_from_channels(existing.channels)
        
        # Block adding EPG-covered channels from a lower-priority source if the match already has a higher-priority source.
        # This prevents news crawlers/Gemini from incorrectly adding linear channels like RTP or TVI to matches
        # that are already scheduled in the official EPG on other channels (like SIC/Sport TV).
        norm_ch = normalize_channel_name(channel)
        is_epg_channel = norm_ch in EPG_CHANNELS
        if is_epg_channel and get_source_priority(source) < get_source_priority(existing_src):
            logger.info(
                f"Normalizer: Blocked adding EPG channel {norm_ch} to match {existing.home_team} vs {existing.away_team} "
                f"from lower-priority source {source} (existing source: {existing_src})"
            )
        else:
            existing.add_channel(channel)
        
        def is_match_info_source(src: str) -> bool:
            return src in ("zerozero", "news", "loaded")
            
        should_update_time = False
        
        # If the new time is later, it is much more likely to be the actual kickoff (vs pre-match show)
        if kickoff_time > existing.kickoff_time:
            # We always prefer a later time if the current one is from EPG
            if not is_match_info_source(existing_src) or is_match_info_source(source):
                should_update_time = True
        elif kickoff_time < existing.kickoff_time:
            # If the new time is earlier, we only update if the existing time was EPG and the new one is closer to kickoff,
            # but we protect against overwriting a later kickoff time with an earlier EPG time.
            time_diff_earlier = (existing.kickoff_time - kickoff_time).total_seconds()
            if time_diff_earlier <= 15 * 60:  # small differences are fine
                if get_source_priority(source) > get_source_priority(existing_src):
                    should_update_time = True
        else:
            # Exact same time, update source/metadata if priority is higher
            if get_source_priority(source) > get_source_priority(existing_src):
                should_update_time = True

        if should_update_time:
            logger.info(
                f"Updating kickoff time for {home_team} vs {away_team} "
                f"from {existing.kickoff_time} to {kickoff_time} "
                f"(source: {source} overrides {existing_src})"
            )
            existing.kickoff_time = kickoff_time
            existing.source = source
            
        # Update team names to the version without acronyms if applicable (keeps display clean)
        if has_acronyms(existing.home_team) and not has_acronyms(home_team):
            existing.home_team = home_team
        if has_acronyms(existing.away_team) and not has_acronyms(away_team):
            existing.away_team = away_team

        # Update competition if the new one is more specific (existing is generic or missing)
        GENERIC_COMPETITIONS = {"futebol", "desporto", "sports", "football", "masculino", "feminino", "rugby", "futsal", "basquetebol", "andebol", "voleibol", "hoquei", "triatlo", "tenis", "ténis"}
        existing_comp_lower = existing.competition.lower() if existing.competition else ""
        new_comp_lower = competition.lower() if competition else ""
        if competition and (not existing.competition or existing_comp_lower in GENERIC_COMPETITIONS) and (new_comp_lower not in GENERIC_COMPETITIONS):
            existing.competition = competition

        # Update stream_url if provided, or default for DAZN Online
        if stream_url:
            existing.stream_url = stream_url
        elif "DAZN Online" in existing.channels and not existing.stream_url:
            existing.stream_url = "https://www.dazn.com/pt-PT/home"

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
            stream_url=stream_url or ("https://www.dazn.com/pt-PT/home" if channel == "DAZN Online" else None),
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

    # Friendly / Particular / Preparação
    if any(kw in lower for kw in ["particular", "preparacao", "preparação", "amigavel", "amigável", "friendly"]):
        if not any(kw in lower for kw in ["mundial", "world cup", "euro", "taça", "taca", "copa", "champions", "liga", "championship"]):
            return "Jogo Particular"

    # Mundial / World Cup / Campeonato do Mundo / FIFA
    if any(kw in lower for kw in ["mundial", "world cup", "campeonato do mundo", "fifa"]):
        year_match = re.search(r"\b(20\d{2})\b", lower)
        if year_match:
            year = year_match.group(1)
            if "sub-17" in lower or "sub - 17" in lower or "u17" in lower:
                return f"Mundial Sub-17 {year}"
            if "sub-20" in lower or "sub - 20" in lower or "u20" in lower:
                return f"Mundial Sub-20 {year}"
            return f"Mundial {year}"

    # UEFA Champions League
    if "champions" in lower or "liga dos campeoes" in lower or "liga dos campeões" in lower:
        return "UEFA Champions League"

    # UEFA Europa League
    if "europa league" in lower or "liga europa" in lower:
        return "UEFA Europa League"

    # UEFA Conference League
    if "conference league" in lower or "liga conferencia" in lower or "liga conferência" in lower:
        return "UEFA Conference League"

    # UEFA Euro / Euros (using regex word boundary to prevent matching "Europa" / "Europa League")
    if re.search(r"\beuros?\b", lower) or "campeonato da europa" in lower or "campeonato de europa" in lower:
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
        if "legends" in lower:
            return "Liga Portugal Legends"
        if re.search(r"\b2\b", lower) or "sabseg" in lower:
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


TEAM_MAP_EN_TO_PT = {
    "england": "Inglaterra",
    "congo dr": "RD do Congo",
    "denmark": "Dinamarca",
    "spain": "Espanha",
    "belgium": "Bélgica",
    "senegal": "Senegal",
    "portugal": "Portugal",
    "croatia": "Croácia",
    "switzerland": "Suíça",
    "algeria": "Argélia",
    "australia": "Austrália",
    "egypt": "Egito",
    "usa": "Estados Unidos",
    "bosnia and herzegovina": "Bósnia-Herzegovina",
    "italy": "Itália",
    "mexico": "México",
    "south africa": "África do Sul",
    "brazil": "Brasil",
    "morocco": "Marrocos",
    "colombia": "Colômbia",
    "canada": "Canadá",
    "ghana": "Gana",
    "france": "França",
    "japan": "Japão",
    "germany": "Alemanha",
    "ecuador": "Equador",
    "haiti": "Haiti",
    "iraq": "Iraque",
    "jordan": "Jordânia",
    "qatar": "Catar",
    "sweden": "Suécia",
    "tunisia": "Tunísia",
    "türkiye": "Turquia",
    "uruguay": "Uruguai",
    "uzbekistan": "Usbequistão",
    "korea republic": "Coreia do Sul",
    "netherlands": "Holanda",
    "new zealand": "Nova Zelândia",
    "panama": "Panamá",
    "paraguay": "Paraguai",
    "saudi arabia": "Arábia Saudita",
    "scotland": "Escócia",
    "austria": "Áustria",
    "czechia": "República Checa",
    "czech republic": "República Checa",
    "côte d'ivoire": "Costa do Marfim",
    "curaçao": "Curaçau",
    "norway": "Noruega"
}

def clean_team_name_for_matching(name: str) -> str:
    n = name.lower().strip()
    n = re.sub(r"\s+", " ", n)
    pt_name = TEAM_MAP_EN_TO_PT.get(n, n)
    norm = normalize_team_name(pt_name).lower()
    
    # Strip common prefixes/suffixes/acronyms for robust matching comparison
    # e.g., 'fc', 'sc', 'sl', 'cr', 'cf', 'cd', 'gd', 'ud', 'ad', 'rc', 'ac', 'slb', 'fcp', 'scp', 'cp'
    norm = re.sub(r'\b(f\.?\s*c\.?|s\.?\s*c\.?|s\.?\s*l\.?|c\.?\s*r\.?|c\.?\s*f\.?|c\.?\s*d\.?|g\.?\s*d\.?|u\.?\s*d\.?|a\.?\s*d\.?|r\.?\s*c\.?|a\.?\s*c\.?|s\.?\s*l\.?\s*b\.?|f\.?\s*c\.?\s*p\.?|s\.?\s*c\.?\s*p\.?|c\.?\s*p\.?)\b', '', norm)
    # Collapse multiple spaces and strip
    norm = re.sub(r"\s+", " ", norm).strip()
    return norm


def has_acronyms(name: str) -> bool:
    """Check if the team name contains common acronyms or prefixes."""
    norm = name.lower()
    return bool(re.search(r'\b(f\.?c\.?|s\.?c\.?|s\.?l\.?|c\.?r\.?|c\.?f\.?|c\.?d\.?|g\.?d\.?|u\.?d\.?|a\.?d\.?|r\.?c\.?|a\.?c\.?|s\.?l\.?b\.?|f\.?c\.?p\.?|s\.?c\.?p\.?|c\.?p\.?)\b', norm))


def enrich_match_from_api(match: Match, competition: str | None = None, description: str | None = None):
    # Fallback: FIFA tournament calendar API lookup for World Cup 2026 matches (only for stadium)
    if not getattr(match, "stadium", None) and competition and any(kw in competition.lower() for kw in ["mundial", "world cup", "campeonato do mundo", "fifa"]):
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
                fifa_home = fifa_home_list[0].get("Description", "")
                fifa_away = fifa_away_list[0].get("Description", "")
                
                fifa_home_clean = clean_team_name_for_matching(fifa_home)
                fifa_away_clean = clean_team_name_for_matching(fifa_away)
                
                if (fifa_home_clean == home_clean and fifa_away_clean == away_clean) or (fifa_home_clean == away_clean and fifa_away_clean == home_clean):
                    stadium_data = m.get("Stadium") or {}
                    stadium_names = stadium_data.get("Name", [])
                    if stadium_names:
                        match.stadium = stadium_names[0].get("Description")
                        break
