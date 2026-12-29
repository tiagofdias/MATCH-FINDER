"""
ONDEBOLA — Filtering Engine.

Two-pass keyword filter that separates actual live matches
from studio shows, punditry, magazine programs, and replay/recap broadcasts.

Exclude keywords have HIGHER priority than include keywords.
If a title matches both, it is discarded.

Replay detection:
- Explicit markers: (Rep), (Repetição), (Repeticao) in title/subtitle
- Duration-based: broadcasts shorter than 90 minutes for a football match
  are highlights/recaps, not full live games (a live match is 90+ min)
- Exception: broadcasts with "(Direto)" are always considered live
"""

import re
import unicodedata
from datetime import datetime


# --- Keywords ---
# These are matched case-insensitively against the program title.

INCLUDE_KEYWORDS: list[str] = [
    "DIRETO",
    "EM DIRETO",
    "AO VIVO",
    "JOGO",
    "JOGOS",
    "FUTEBOL",
    "LIGA",
    "TAÇA",
    "COPA",
    "CHAMPIONS",
    "EUROPA LEAGUE",
    "CONFERENCE LEAGUE",
    "MUNDIAL",
    "WORLD CUP",
    "QUALIFICAÇÃO",
    "ELIMINATÓRIAS",
    "PREMIER LEAGUE",
    "LA LIGA",
    "SERIE A",
    "BUNDESLIGA",
    "LIGUE 1",
    "EREDIVISIE",
    "SUPERTAÇA",
    "SUPERCOPA",
    "COMMUNITY SHIELD",
    "TROFÉU",
    "TROFEU",
    "TORNEIO",
    "AMIGÁVEL",
    "AMIGAVEL",
    "PARTICULAR",
]

EXCLUDE_KEYWORDS: list[str] = [
    "ANTEVISÃO",
    "PRÉ-JOGO",
    "PRE-JOGO",
    "RESCALDO",
    "ESTÚDIO",
    "STUDIO",
    "MAGAZINE",
    "ANÁLISE",
    "ANALISE",
    "DEBATE",
    "CONFERÊNCIA",
    "CONFERENCIA",
    "FLASH",
    "PÓS-JOGO",
    "POS-JOGO",
    "PRÉ-MATCH",
    "PRE-MATCH",
    "PRÉ MATCH",
    "PRE MATCH",
    "PÓS-MATCH",
    "POS-MATCH",
    "PÓS MATCH",
    "POS MATCH",
    "POST-MATCH",
    "POST MATCH",
    "RESUMO",
    "RESUMOS",
    "OPINIÃO",
    "OPINIAO",
    "TERTÚLIA",
    "TERTULIA",
    "ENTREVISTA",
    "PROGRAMA",
    "TALK SHOW",
    "HIGHLIGHTS",
    "MELHORES MOMENTOS",
    "GOLOS DA JORNADA",
    "AQUECE",
    "VAIS ENTRAR",
    "A SEGUIR",
    "MELHORES LANCES",
    "FOLLOW MY TEAM",
    # Studio / magazine shows about football that aren't matches
    "ESTÁDIO",
    "ESTADIO",
    "ANDAMENTE",
    "ERA UMA VEZ",
    "ARQUIVO",
    "CÂNDIDO",
    "CANDIDO",
    "NOITE INFORMATIVA",
    "ÚLTIMAS NOTÍCIAS",
    "ULTIMAS NOTICIAS",
    "NOTÍCIAS",
    "NOTICIAS",
    "DIÁRIO",
    "DIARIO",
    "ESPECIAL INFORMAÇÃO",
    "ESPECIAL INFORMACAO",
    "JORNAL",
    "RODA DE IMPRENSA",
    "O MEU CLUBE",
    "QUADRA MÁGICA",
    "QUADRA MAGICA",
    "11 NO MUNDIAL",
    # Non-football sports exclusions
    "GOLFE",
    "TÉNIS",
    "TENIS",
    "CICLISMO",
    "GOLF",
    "ATLETISMO",
    "NATAÇÃO",
    "NATACAO",
    "MOTO GP",
    "MOTOGP",
    "FORMULA 1",
    "FÓRMULA 1",
    "WRESTLING",
    "COMBATE",
    "PADEL",
    "SNOOKER",
    "DARDOS",
    "AUTOMOBILISMO",
    "KARTING",
    "GINÁSTICA",
    "GINASTICA",
    "HIPISMO",
    "VELA",
]


def _normalize_text(text: str) -> str:
    """
    Normalize text for comparison:
    - Uppercase
    - Strip accents (NFD decomposition)
    - Collapse whitespace
    """
    upper = text.upper().strip()
    # Decompose accented chars and strip combining marks
    nfkd = unicodedata.normalize("NFKD", upper)
    stripped = "".join(c for c in nfkd if not unicodedata.combining(c))
    # Collapse multiple spaces
    return re.sub(r"\s+", " ", stripped)


def _has_match_pattern(title: str) -> bool:
    """
    Check if the title contains a 'Team A x Team B' or 'Team A vs Team B' pattern,
    which is a strong signal that this is an actual match broadcast.
    """
    # Common match separators in Portuguese TV listings
    # We require a space before and after the separator, and we exclude generic single hyphens
    # since many show titles use hyphens (e.g. "Episódio 1 - Novo Programa")
    patterns = [
        r"\b\w+\s+(?:x|vs\.?|versus)\s+\w+\b",  # "Porto x Benfica"
        r"\b\w+\s+\d+\s*[-x]\s*\d+\s+\w+\b",  # "Porto 2-1 Benfica" (live score)
        r"\b[A-Z]\w+\s+[-–—]\s+[A-Z]\w+\b",    # "Porto - Benfica" (capitalized words around hyphen)
    ]
    normalized = _normalize_text(title)
    return any(re.search(p, normalized, re.IGNORECASE) for p in patterns)


def is_studio_coverage(title: str, competition: str | None = None, extra: dict | None = None) -> bool:
    """Studio coverage may be live and name the teams without showing the match."""
    extra = extra or {}
    fields = (title, competition, extra.get('sub_title'), extra.get('programme_title'))
    patterns = (
        r'\bV\s*\+\s*FUTEBOL\b', r'\bESTUDIO\b', r'\bSTUDIO\b',
        r'\bTEMPO\s+FINAL\b', r'\b(?:PRE|POS|POST)[\s-]+(?:MATCH|JOGO)\b',
        r'\b(?:ANTEVISAO|AQUECIMENTO|RESCALDO|DEBATE|TERTULIA)\b',
    )
    if any(re.search(pattern, _normalize_text(field))
           for field in fields if field for pattern in patterns):
        return True
    # Descriptions can mention the stadium or a separate pre-match show.
    # Reject explicit studio identities rather than ordinary venue text.
    description = _normalize_text(extra.get('description') or '')
    return bool(re.search(r'\b(?:ESTUDIO\s+ESTADIO|TEMPO\s+FINAL)\b|\bV\s*\+\s*FUTEBOL\b', description))


def _is_past_season(text: str | None) -> bool:
    """
    Detect if a season indicator (like 2025-26, 25/26, 2526) in the text
    belongs to a past season compared to the current date.
    
    To avoid false positives with day-month dates (e.g., 05/06), we only
    consider seasons starting from 2015 (y1 >= 15).
    """
    if not text:
        return False
        
    now = datetime.now()
    current_year = now.year
    current_month = now.month
    
    # Transition month is June (6). From June 1st, the active/upcoming season is the next one.
    if current_month >= 6:
        current_season_ending_year = current_year + 1
    else:
        current_season_ending_year = current_year
        
    # Pattern 1: e.g. 2025-26, 2025/26, 25-26, 25/26
    matches1 = re.findall(r'\b(?:20)?(\d{2})\s*[-/]\s*(?:20)?(\d{2})\b', text)
    for y1_str, y2_str in matches1:
        try:
            y1 = int(y1_str)
            y2 = int(y2_str)
            if y1 >= 15 and (y2 == (y1 + 1) % 100 or y2 == y1 + 1):
                full_y2 = 2000 + y2 if y2 < 100 else y2
                if full_y2 < current_season_ending_year:
                    return True
        except ValueError:
            pass

    # Pattern 2: e.g. 2526, 2425 (four digit concatenated years)
    matches2 = re.findall(r'\b(\d{2})(\d{2})\b', text)
    for y1_str, y2_str in matches2:
        try:
            y1 = int(y1_str)
            y2 = int(y2_str)
            if y1 >= 15 and y2 == (y1 + 1) % 100:
                full_y2 = 2000 + y2
                if full_y2 < current_season_ending_year:
                    return True
        except ValueError:
            pass
            
    return False


def should_include(title: str, competition: str | None = None, extra: dict | None = None) -> bool:
    """
    Determine whether a program represents an actual live match.

    Three-pass filter:
    1. REPLAY pass — check for explicit replay markers and duration-based detection
    2. EXCLUDE pass — if any exclude keyword is found in title or competition, reject.
    3. INCLUDE pass — require at least one include keyword OR a match pattern.

    Args:
        title: Programme title
        competition: Competition name (if known)
        extra: Optional dict with metadata like duration_minutes, sub_title, etc.

    Returns True if the event should be kept.
    """
    if not title or not title.strip():
        return False

    programme_text = ' '.join([title or '', (extra or {}).get('sub_title') or '', (extra or {}).get('programme_title') or ''])
    programme_text = ''.join(char for char in unicodedata.normalize('NFD', programme_text.lower()) if unicodedata.category(char) != 'Mn')
    if re.search(r'\b(?:radio|relato|audio only|watch\s*along|live reaction|reacao ao vivo|sem imagens)\b', programme_text):
        return False
    if is_studio_coverage(title, competition, extra):
        return False

    normalized_title = _normalize_text(title)
    
    # Discard matches with undecided opponents / placeholders
    placeholders = ["DEFINIR", "CONFIRMAR", "TBD", "VENCEDOR", "PERDEDOR", "VENCEDORA", "PERDEDORA", "TO BE DECIDED", "A DECIDIR", "POR DECIDIR", "A DEFINIR"]
    if any(p in normalized_title for p in placeholders):
        return False
    normalized_comp = _normalize_text(competition) if competition else ""
    extra = extra or {}

    # Check against FIFA calendar kickoff times
    matches_fifa_kickoff = False
    start_time = extra.get("start_time")
    comp_lower = competition.lower() if competition else ""
    is_wc_comp = any(kw in comp_lower for kw in ["mundial", "world cup", "campeonato do mundo", "fifa"])
    
    if start_time and is_wc_comp:
        try:
            from app.normalizer import get_fifa_calendar, clean_team_name_for_matching, parse_teams_from_title, is_unresolved_team
            calendar = get_fifa_calendar()
            if calendar:
                target_date_str = start_time.strftime("%Y-%m-%dT%H:%M:%SZ")
                
                # Parse teams from title/description to ensure we verify the correct matchup
                epg_teams = parse_teams_from_title(title)
                if not epg_teams and extra:
                    desc = extra.get("description", "")
                    sub = extra.get("sub_title", "")
                    if desc:
                        epg_teams = parse_teams_from_title(desc)
                    if not epg_teams and sub:
                        epg_teams = parse_teams_from_title(sub)
                
                for m in calendar:
                    if m.get("Date") == target_date_str:
                        # Check if we have resolved teams (not placeholders like 'A Definir')
                        has_resolved_teams = epg_teams and not (is_unresolved_team(epg_teams[0]) or is_unresolved_team(epg_teams[1]))
                        
                        if has_resolved_teams:
                            # Verify that the parsed teams match the teams playing at this kickoff time
                            home_data = m.get("Home") or {}
                            away_data = m.get("Away") or {}
                            fifa_home_list = home_data.get("TeamName", [])
                            fifa_away_list = away_data.get("TeamName", [])
                            if fifa_home_list and fifa_away_list:
                                fifa_home = fifa_home_list[0].get("Description", "")
                                fifa_away = fifa_away_list[0].get("Description", "")
                                
                                h_clean = clean_team_name_for_matching(epg_teams[0])
                                a_clean = clean_team_name_for_matching(epg_teams[1])
                                fh_clean = clean_team_name_for_matching(fifa_home)
                                fa_clean = clean_team_name_for_matching(fifa_away)
                                
                                if {h_clean, a_clean} == {fh_clean, fa_clean}:
                                    matches_fifa_kickoff = True
                                    break
                        else:
                            # Generic placeholder at a kickoff time
                            matches_fifa_kickoff = True
                            break
        except Exception:
            pass

    # --- Pass 0: Replay / Recap detection ---
    
    # TV broadcasts (XMLTV) must contain a live indicator (e.g. 'Direto', 'Ao Vivo', 'Live')
    # in the title, subtitle, or description. Otherwise, it is a replay/rerun of a past match.
    # Exception: YouTube streams and RTP's own transmission calendar are inherently live.
    source = extra.get("source", "")
    if source not in ("youtube", "rtp_youtube", "rtp"):
        # Generalist channels (RTP, SIC, TVI) broadcast sports almost exclusively live.
        # We can bypass the live indicator requirement for them.
        channel = extra.get("channel", "")
        is_generalist = any(g in channel.upper() for g in ["RTP", "SIC", "TVI"]) if channel else False
        is_sport_tv = any(s in channel.upper() for s in ["SPORT TV", "SPORTTV"]) if channel else False
        
        # SPORT TV+ is a basic sports news/highlights channel. It never broadcasts live premium matches
        # (like the World Cup). Therefore, EPG items on SPORT TV+ must never bypass the live indicator
        # check using matches_fifa_kickoff, as they are always replays or studio shows.
        is_sport_tv_plus = any(sp in channel.upper() for sp in ["SPORT TV+", "SPORTTV+"]) if channel else False
        
        if is_sport_tv_plus:
            has_live_indicator = is_generalist
        else:
            has_live_indicator = is_generalist or matches_fifa_kickoff
        live_patterns = [r"\bdireto\b", r"\bem direto\b", r"\bao vivo\b", r"\blive\b", r"\bdirecto\b"]
        
        title_lower = title.lower()
        if any(re.search(pat, title_lower) for pat in live_patterns):
            has_live_indicator = True
            
        sub_title = extra.get("sub_title", "")
        if sub_title and any(re.search(pat, sub_title.lower()) for pat in live_patterns):
            has_live_indicator = True
            
        desc = extra.get("description", "")
        if desc and any(re.search(pat, desc.lower()) for pat in live_patterns):
            has_live_indicator = True

        # Duration-based live detection for Sport TV channels.
        # The sporttv_xz feed (Sport TV's official internal EPG) never uses
        # (Direto) tags, but its entries ARE live broadcasts when they have a
        # match pattern ("TEAM A X TEAM B") and duration >= 90 minutes.
        # Replays/highlights in this feed are always < 90 minutes.
        if not has_live_indicator and is_sport_tv and not is_sport_tv_plus:
            dur = extra.get("duration_minutes", 0)
            title_has_matchup = _has_match_pattern(title)
            desc_has_matchup = _has_match_pattern(desc) if desc else False
            if (title_has_matchup or desc_has_matchup) and dur >= 90:
                # Only apply this fallback to the official Sport TV EPG feed
                if extra.get("feed_type") == "official":
                    has_live_indicator = True

        if not has_live_indicator:
            return False

    # Check for past season replays (e.g. 2025-26 season games in June 2026)
    if _is_past_season(title) or _is_past_season(competition):
        return False
    if extra:
        if _is_past_season(extra.get("sub_title")) or _is_past_season(extra.get("description")):
            return False
            
    # Check for explicit replay markers in title
    # (Rep), (Repetição), (Repeticao) — common in Portuguese EPG
    replay_title_markers = [r"\(REP\)", r"\(REPETICAO\)", r"\(REPETIÇÃO\)", r"\(REPETIÇÃO\)"]
    for marker in replay_title_markers:
        if re.search(marker, title, re.IGNORECASE):
            return False
    
    # Check subtitle for replay markers
    sub_title = extra.get("sub_title", "")
    if sub_title:
        sub_upper = sub_title.upper()
        if "(REPETICAO)" in sub_upper or "(REPETIÇÃO)" in sub_upper or "REPETICAO" in sub_upper:
            return False
    
    # Whole-word replay checks (using word boundaries to prevent matching e.g. "República")
    for rep_kw in ["REP", "REPETICAO", "DIFERIDO", "GRAVADO", "REPLAY"]:
        pattern = rf"\b{rep_kw}\b"
        if re.search(pattern, normalized_title):
            return False
        if normalized_comp and re.search(pattern, normalized_comp):
            return False

    # Duration-based and channel-aware replay detection:
    # 
    # Sport TV heavily replays Mundial/World Cup games throughout the day.
    # Live Mundial games on Sport TV are always marked with "(Direto)".
    # For Mundial games on Sport TV without "(Direto)", they're replays.
    #
    # For other content (non-Mundial on Sport TV, or any channel),
    # we only reject broadcasts shorter than 90 minutes (recap/highlight shows).
    duration_minutes = extra.get("duration_minutes", 0)
    has_direto = bool(re.search(r"\(DIRETO\)", title, re.IGNORECASE))
    has_matchup = _has_match_pattern(title)

    # Also check description and sub-title for match patterns.
    # Some EPG entries (e.g. TVI's "Troféu do Algarve 2026") place the
    # matchup ("SL Benfica vs CR Flamengo") in the description, not the title.
    sub_title_text = extra.get("sub_title", "")
    desc_text = extra.get("description", "")
    if not has_matchup and desc_text:
        has_matchup = _has_match_pattern(desc_text)
    if not has_matchup and sub_title_text:
        has_matchup = _has_match_pattern(sub_title_text)

    # Normalize description and sub-title for keyword checks
    normalized_desc = _normalize_text(desc_text) if desc_text else ""
    normalized_sub = _normalize_text(sub_title_text) if sub_title_text else ""
    
    # Detect if this is a Mundial game on Sport TV
    channel = extra.get("channel", "")
    is_sport_tv = "SPORT TV" in channel.upper() if channel else False
    
    comp_lower = competition.lower() if competition else ""
    desc_lower = desc_text.lower() if desc_text else ""
    wc_keywords = ["mundial", "world cup", "campeonato do mundo", "fifa"]
    is_mundial = any(kw in title.lower() for kw in wc_keywords) or \
                 any(kw in comp_lower for kw in wc_keywords) or \
                 any(kw in desc_lower for kw in wc_keywords)
    
    if has_matchup and not has_direto and not matches_fifa_kickoff:
        if is_sport_tv and is_mundial:
            # Sport TV Mundial games without (Direto): use duration to distinguish.
            # The sporttv_xz feed never has (Direto), so we can't reject purely
            # on that basis. Live WC matches are >= 90 min; replays/highlights < 90 min.
            if duration_minutes > 0 and duration_minutes < 90:
                return False
        elif duration_minutes > 0 and duration_minutes < 90:
            # Any channel: short broadcasts are recap/highlights
            return False

    # --- Pass 1: Exclusion ---
    for keyword in EXCLUDE_KEYWORDS:
        kw_norm = _normalize_text(keyword)
        if kw_norm in normalized_title:
            return False
        if normalized_comp and kw_norm in normalized_comp:
            return False

    # If it matches a FIFA calendar kickoff time and passed exclusion, it's a live match
    if matches_fifa_kickoff:
        return True

    # --- Pass 2: Inclusion ---
    # Check title, competition, description, and sub-title for include keywords
    for keyword in INCLUDE_KEYWORDS:
        kw_norm = _normalize_text(keyword)
        if kw_norm in normalized_title:
            return True
        if normalized_comp and kw_norm in normalized_comp:
            return True
        if normalized_desc and kw_norm in normalized_desc:
            return True
        if normalized_sub and kw_norm in normalized_sub:
            return True

    # --- Pass 3: Pattern matching ---
    # has_matchup already covers title + description + sub-title
    if has_matchup:
        return True

    return False


def filter_events(events: list[dict]) -> list[dict]:
    """
    Filter a list of raw event dicts, keeping only actual matches.
    Each event must have a 'title' key. Optionally uses 'extra' for duration-based filtering.
    """
    return [
        e for e in events
        if should_include(e.get("title", ""), e.get("competition"), e.get("extra"))
    ]


def is_channel_allowed_for_competition(channel_name: str, competition_name: str, home_team: str = "") -> bool:
    """
    Validate if a television channel or stream holds rights to broadcast a competition in Portugal.
    This prevents false positives (e.g. news/highlights/preview articles published by DAZN being mistaken for a broadcast).
    """
    ch_upper = channel_name.upper().strip()
    comp_lower = competition_name.lower().strip() if competition_name else ""

    # Benfica TV / BTV is only allowed for Benfica home matches
    if ch_upper in ["BENFICA TV", "BTV"] or any(ch_upper.startswith(p) for p in ["BENFICA TV ", "BTV "]):
        if home_team:
            return "benfica" in home_team.lower()
        return True

    # FIFA World Cup / Campeonato do Mundo / Mundial
    if "mundial" in comp_lower or "world cup" in comp_lower or "campeonato do mundo" in comp_lower:
        # Permitted: RTP, SIC, TVI, SPORT TV, LivemodeTV
        allowed_prefixes = ["RTP", "SIC", "TVI", "SPORT TV", "SPORTTV", "LIVEMODETV"]
        return any(ch_upper.startswith(p) for p in allowed_prefixes)

    # UEFA Champions League / Liga dos Campeões
    if "champions" in comp_lower or "campeoes" in comp_lower:
        # Permitted: DAZN, Eleven Sports, SPORT TV, RTP
        allowed_prefixes = ["DAZN", "ELEVEN", "SPORT TV", "SPORTTV", "RTP"]
        return any(ch_upper.startswith(p) for p in allowed_prefixes)

    # UEFA Europa League / UEFA Conference League
    if "europa league" in comp_lower or "conference league" in comp_lower or "uefa euro" in comp_lower:
        # Permitted: DAZN, Eleven Sports, SPORT TV, SIC, LivemodeTV
        allowed_prefixes = ["DAZN", "ELEVEN", "SPORT TV", "SPORTTV", "SIC", "LIVEMODETV"]
        return any(ch_upper.startswith(p) for p in allowed_prefixes)

    # Liga Portugal / Primeira Liga
    if "liga portugal" in comp_lower or "primeira liga" in comp_lower:
        # Permitted: SPORT TV, Benfica TV, BTV
        allowed_prefixes = ["SPORT TV", "SPORTTV", "BENFICA TV", "BTV"]
        return any(ch_upper.startswith(p) for p in allowed_prefixes)

    # Taça de Portugal
    if "taca de portugal" in comp_lower:
        # Permitted: RTP, SPORT TV, Canal 11
        allowed_prefixes = ["RTP", "SPORT TV", "SPORTTV", "CANAL 11", "CANAL11"]
        return any(ch_upper.startswith(p) for p in allowed_prefixes)

    # Futsal competitions
    if "futsal" in comp_lower:
        # Permitted: Canal 11, Sporting TV, Benfica TV, BTV, Sport TV, RTP
        allowed_prefixes = ["CANAL 11", "CANAL11", "SPORTING TV", "SPORTINGTV", "BENFICA TV", "BTV", "SPORT TV", "SPORTTV", "RTP"]
        return any(ch_upper.startswith(p) for p in allowed_prefixes)

    # Default to true for other/unknown competitions to avoid blocking correct local guides
    return True

