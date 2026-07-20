"""
ONDEBOLA — API Router (In-Memory).
No database dependencies.
"""

import logging
from collections import defaultdict
from datetime import datetime, timedelta, timezone

from fastapi import APIRouter, Query

from app.models import MATCHES, Match, LAST_UPDATE
from app.schemas import DateGroupResponse, HealthResponse, MatchResponse, ScheduleResponse

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api")


def _match_to_response(match: Match) -> MatchResponse:
    """Convert Match to Pydantic MatchResponse."""
    from app.competition_classifier import load_competition_map
    comp_map = load_competition_map()
    comp_clean = match.competition
    if match.competition in comp_map:
        val = comp_map[match.competition]
        comp_clean = val.get("pt") if isinstance(val, dict) else val

    kickoff_utc = match.kickoff_time.replace(tzinfo=timezone.utc) if match.kickoff_time.tzinfo is None else match.kickoff_time
    return MatchResponse(
        id=match.id,
        home_team=match.home_team,
        away_team=match.away_team,
        kickoff_time=kickoff_utc,
        channels=match.get_channels(),
        competition=comp_clean,
        status=match.status,
        sport=match.sport,
        gender=match.gender,
        stream_url=getattr(match, 'stream_url', None),
        stadium=getattr(match, 'stadium', None),
    )


def _group_by_date(matches: list[Match]) -> list[DateGroupResponse]:
    """Group matches by date and sort chronologically."""
    groups: dict[str, list[MatchResponse]] = defaultdict(list)

    for match in matches:
        date_key = match.kickoff_time.strftime("%Y-%m-%d")
        groups[date_key].append(_match_to_response(match))

    # Sort each group's matches by kickoff time
    result = []
    for date_key in sorted(groups.keys()):
        group_matches = sorted(groups[date_key], key=lambda m: m.kickoff_time)
        result.append(DateGroupResponse(date=date_key, matches=group_matches))

    return result


def _get_competition_translations() -> dict[str, str]:
    from app.competition_classifier import load_competition_map
    comp_map = load_competition_map()
    translations = {}
    for val in comp_map.values():
        if isinstance(val, dict):
            pt_name = val.get("pt")
            en_name = val.get("en")
            if pt_name and en_name and pt_name != en_name:
                translations[pt_name] = en_name
    return translations


@router.get("/matches", response_model=ScheduleResponse)
async def get_matches(
    channel: str | None = Query(None, description="Filter by channel name"),
    competition: str | None = Query(None, description="Filter by competition"),
    status: str | None = Query(None, description="Filter by status"),
    days: int = Query(7, ge=1, le=30, description="Number of days to look ahead"),
):
    """
    Get upcoming matches grouped by date from memory.
    """
    now = datetime.utcnow()
    cutoff = now + timedelta(days=days)

    matches = []
    for m in MATCHES.values():
        # Include matches that kicked off up to 3 hours ago, and within the cutoff days
        if (m.kickoff_time >= now - timedelta(hours=3)) and (m.kickoff_time <= cutoff):
            # Apply status filter
            if status and m.status != status:
                continue
            # Apply competition filter (case-insensitive substring)
            if competition and (not m.competition or competition.lower() not in m.competition.lower()):
                continue
            # Apply channel filter (case-insensitive substring)
            if channel:
                channel_upper = channel.upper()
                if not any(channel_upper in ch.upper() for ch in m.get_channels()):
                    continue
            matches.append(m)

    # Sort all matches chronologically by kickoff time before grouping
    matches.sort(key=lambda m: m.kickoff_time)

    groups = _group_by_date(matches)
    total = sum(len(g.matches) for g in groups)

    return ScheduleResponse(
        total=total,
        groups=groups,
        competition_translations=_get_competition_translations()
    )


@router.get("/matches/today", response_model=ScheduleResponse)
async def get_today_matches():
    """Get today's matches only from memory."""
    now = datetime.utcnow()
    today_start = now.replace(hour=0, minute=0, second=0, microsecond=0)
    today_end = today_start + timedelta(days=1)

    matches = []
    for m in MATCHES.values():
        if today_start <= m.kickoff_time < today_end:
            matches.append(m)

    matches.sort(key=lambda m: m.kickoff_time)

    groups = _group_by_date(matches)
    total = sum(len(g.matches) for g in groups)

    return ScheduleResponse(
        total=total,
        groups=groups,
        competition_translations=_get_competition_translations()
    )


@router.get("/health", response_model=HealthResponse)
async def health_check():
    """Health check endpoint with in-memory match count."""
    count = len(MATCHES)
    
    # Get the latest update timestamp from MATCHES
    latest_update = None
    if MATCHES:
        latest_update = max(m.updated_at for m in MATCHES.values())

    return HealthResponse(
        status="healthy",
        matches_count=count,
        last_scrape=latest_update.isoformat() if latest_update else None,
    )


@router.post("/scrape")
@router.get("/scrape")
async def manual_scrape():
    """
    Manually trigger a scrape cycle using the real scrapers in priority order.
    Saves results directly into the MATCHES dictionary in RAM.
    """
    from app.filtering import should_include
    from app.normalizer import parse_teams_from_title, upsert_match, detect_sport_and_gender
    from app.scrapers.youtube import YouTubeScraper
    from app.scrapers.xmltv import XMLTVScraper

    scrapers = [
        YouTubeScraper(),
        XMLTVScraper(),
    ]

    total_raw = 0
    processed = 0
    filtered_out = 0
    errors = 0

    for scraper in scrapers:
        try:
            logger.info(f"Manual scrape running: {scraper.name}")
            raw_events = await scraper.fetch_schedule()
            total_raw += len(raw_events)

            for event in raw_events:
                # Apply filtering
                if not should_include(event.title, event.competition, event.extra):
                    filtered_out += 1
                    continue

                # Parse team names from title
                teams = parse_teams_from_title(event.title)
                if not teams and event.extra:
                    desc = event.extra.get("description", "")
                    sub = event.extra.get("sub_title", "")
                    if desc:
                        teams = parse_teams_from_title(desc)
                    if not teams and sub:
                        teams = parse_teams_from_title(sub)

                if not teams:
                    filtered_out += 1
                    continue
                home, away = teams

                sport, gender = detect_sport_and_gender(event.title, event.competition)
                stream_url = event.extra.get("url") if event.extra else None

                try:
                    await upsert_match(
                        session=None,  # Dummy session ignored by normalizer
                        home_team=home,
                        away_team=away,
                        kickoff_time=event.start_time,
                        channel=event.channel,
                        competition=event.competition,
                        source=scraper.name,
                        sport=sport,
                        gender=gender,
                        stream_url=stream_url,
                        description=event.extra.get("description") if event.extra else None,
                    )
                    processed += 1
                except Exception as e:
                    logger.error(f"Error upserting match from {scraper.name}: {e}")
                    errors += 1
        except Exception as e:
            logger.error(f"Scraper {scraper.name} failed during manual run: {e}")
            errors += 1

    # Resolve any newly encountered competition categories via Gemini
    try:
        from app.competition_classifier import resolve_pending_competitions
        await resolve_pending_competitions()
    except Exception as e:
        logger.error(f"Failed to resolve pending competitions: {e}")

    return {
        "status": "completed",
        "raw_events": total_raw,
        "processed": processed,
        "filtered_out": filtered_out,
        "errors": errors,
    }


from bs4 import BeautifulSoup
import httpx
from zoneinfo import ZoneInfo

@router.get("/front-pages")
async def get_front_pages(date: str | None = Query(None, description="Date in YYYY-MM-DD format")):
    """
    Retrieve newspaper front pages for Portugal (A Bola, Record, O Jogo) by scraping vercapas.com.
    """
    if not date:
        date = datetime.now(ZoneInfo("Europe/Lisbon")).strftime("%Y-%m-%d")
        
    url = f"https://www.vercapas.com/capas/{date}.html"
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/91.0.4472.124 Safari/537.36"
    }
    
    covers = []
    try:
        async with httpx.AsyncClient() as client:
            response = await client.get(url, headers=headers, timeout=10)
            if response.status_code != 200:
                response = await client.get("https://www.vercapas.com/", headers=headers, timeout=10)
                
            if response.status_code == 200:
                soup = BeautifulSoup(response.text, "html.parser")
                imgs = soup.find_all("img")
                seen = set()
                
                for img in imgs:
                    title = img.get("title", "") or img.get("alt", "") or ""
                    src = img.get("data-src") or img.get("src") or ""
                    if not src:
                        continue
                        
                    if src.startswith("/"):
                        src = "https://www.vercapas.com" + src
                    elif not src.startswith("http"):
                        src = "https://imgs.vercapas.com/" + src
                        
                    name_lower = title.lower()
                    slug = ""
                    if "a bola" in name_lower:
                        slug = "a-bola"
                    elif "record" in name_lower:
                        slug = "record"
                    elif "o jogo" in name_lower:
                        slug = "o-jogo"
                        
                    if slug and slug not in seen:
                        if "covers" in src and "th" in src:
                            seen.add(slug)
                            covers.append({
                                "name": "A Bola" if slug == "a-bola" else ("Record" if slug == "record" else "O Jogo"),
                                "slug": slug,
                                "image": src,
                                "date": date
                            })
                            
        # Sort: A Bola, Record, O Jogo
        order = {"a-bola": 0, "record": 1, "o-jogo": 2}
        covers.sort(key=lambda c: order.get(c["slug"], 9))
    except Exception as e:
        logger.error(f"Error fetching front pages: {e}")
        
    return covers

