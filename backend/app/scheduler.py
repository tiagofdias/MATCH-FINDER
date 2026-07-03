"""
ONDEBOLA — Scheduler.

Uses APScheduler to run scraping jobs at configured times.
Default: 06:00 and 12:00 daily.
"""

import asyncio
import logging
from datetime import datetime, timezone

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger

from app.config import settings

logger = logging.getLogger(__name__)

_scheduler: BackgroundScheduler | None = None


async def _run_scrape_cycle():
    """
    Execute a full scrape → filter → normalize → upsert cycle.
    Runs all enabled scrapers and processes their output.
    """
    from app.filtering import should_include
    from app.normalizer import parse_teams_from_title, upsert_match, clean_team_name_for_matching, is_unresolved_team
    from app.scrapers.xmltv import XMLTVScraper
    from app.scrapers.youtube import YouTubeScraper
    import re

    scrapers = [
        YouTubeScraper(),     # P1: LivemodeTV — free streams
        XMLTVScraper(),       # P2: XMLTV — Benfica TV, DAZN, RTP, SIC, TVI, V+ TVI, Sport TV
    ]

    total_raw = 0
    total_processed = 0
    total_filtered = 0

    all_events = []

    for scraper in scrapers:
        try:
            logger.info(f"Running scraper: {scraper.name}")
            raw_events = await scraper.fetch_schedule()
            total_raw += len(raw_events)
            for event in raw_events:
                if event.start_time.tzinfo is None:
                    event.start_time = event.start_time.replace(tzinfo=timezone.utc)
                else:
                    event.start_time = event.start_time.astimezone(timezone.utc)
                all_events.append((event, scraper.name))
        except Exception as e:
            logger.error(f"Scraper {scraper.name} failed: {e}")

    # Pass 1: Basic content filtering (should_include)
    filtered_events = []
    for event, scraper_name in all_events:
        if should_include(event.title, event.competition, event.extra):
            filtered_events.append((event, scraper_name))
        else:
            total_filtered += 1

    # Parse teams for each event
    parsed_events = []
    for event, scraper_name in filtered_events:
        teams = parse_teams_from_title(event.title)
        if not teams and event.extra:
            desc = event.extra.get("description", "")
            sub = event.extra.get("sub_title", "")
            if desc:
                teams = parse_teams_from_title(desc)
            if not teams and sub:
                teams = parse_teams_from_title(sub)

        if not teams:
            total_filtered += 1
            continue

        parsed_events.append((event, scraper_name, teams))

    # Pass 2: Replay Deduplication (Chronological Grouping)
    matchup_groups = {}
    for event, scraper_name, teams in parsed_events:
        home, away = teams
        h_clean = clean_team_name_for_matching(home)
        a_clean = clean_team_name_for_matching(away)

        # Placeholders are kept individually so they bypass deduplication grouping
        if is_unresolved_team(h_clean) or is_unresolved_team(a_clean):
            key = f"placeholder_{event.start_time.isoformat()}_{event.channel}_{event.title}"
        else:
            key = tuple(sorted([h_clean, a_clean]))

        if key not in matchup_groups:
            matchup_groups[key] = []
        matchup_groups[key].append((event, scraper_name, teams))

    final_events = []
    for key, group in matchup_groups.items():
        if isinstance(key, str):
            final_events.extend(group)
            continue

        if len(group) == 1:
            final_events.extend(group)
            continue

        # Group has multiple broadcasts of the same resolved matchup.
        # Find if any broadcast has an explicit live indicator.
        live_events = []
        for item in group:
            ev = item[0]
            title_lower = ev.title.lower()
            desc_lower = ev.extra.get("description", "").lower() if ev.extra else ""
            sub_lower = ev.extra.get("sub_title", "").lower() if ev.extra else ""
            
            has_live_tag = any(pat in title_lower or pat in desc_lower or pat in sub_lower for pat in ["direto", "ao vivo", "live", "directo"])
            is_gen = any(g in ev.channel.upper() for g in ["RTP", "SIC", "TVI"]) if ev.channel else False
            
            if has_live_tag or is_gen:
                live_events.append(item)

        if live_events:
            # Keep only the live events (allow simulcasts starting within 15 mins)
            earliest_live_time = min(item[0].start_time for item in live_events)
            for item in live_events:
                if abs((item[0].start_time - earliest_live_time).total_seconds()) <= 900:
                    final_events.append(item)
                else:
                    total_filtered += 1
        else:
            # No explicit live indicator, fallback to the chronologically earliest broadcast (allow simulcasts starting within 15 mins)
            earliest_time = min(item[0].start_time for item in group)
            for item in group:
                if abs((item[0].start_time - earliest_time).total_seconds()) <= 900:
                    final_events.append(item)
                else:
                    total_filtered += 1

    # Perform Upserts
    for event, scraper_name, teams in final_events:
        home, away = teams
        from app.normalizer import detect_sport_and_gender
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
                source=scraper_name,
                sport=sport,
                gender=gender,
                stream_url=stream_url,
                description=event.extra.get("description") if event.extra else None,
            )
            total_processed += 1
        except Exception as e:
            logger.error(f"Upsert error [{scraper_name}]: {e}")

    logger.info(
        f"Scrape cycle complete: "
        f"{total_raw} raw → {total_filtered} filtered out → {total_processed} processed"
    )


def _sync_scrape_wrapper():
    """Sync wrapper for APScheduler (which doesn't natively support async jobs)."""
    loop = asyncio.new_event_loop()
    try:
        loop.run_until_complete(_run_scrape_cycle())
    finally:
        loop.close()


def start_scheduler():
    """Start the APScheduler with configured scrape times."""
    global _scheduler

    if _scheduler is not None:
        return

    _scheduler = BackgroundScheduler()

    # Automatic EPG scrape every 3 hours
    _scheduler.add_job(
        _sync_scrape_wrapper,
        trigger=CronTrigger(hour="*/3", minute=0),
        id="scrape_periodic",
        name="EPG scrape cycle every 3 hours",
        replace_existing=True,
    )

    _scheduler.start()
    logger.info(
        "Scheduler started: auto-scraping guide data every 3 hours"
    )


def shutdown_scheduler():
    """Gracefully shut down the scheduler."""
    global _scheduler
    if _scheduler:
        _scheduler.shutdown(wait=False)
        _scheduler = None
        logger.info("Scheduler shut down")
