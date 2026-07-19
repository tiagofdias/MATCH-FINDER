"""
ONDEBOLA — Scheduler.

Uses APScheduler to run scraping jobs at configured times.
Default: 06:00 and 12:00 daily.
"""

import asyncio
import logging
from datetime import datetime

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
    from app.normalizer import parse_teams_from_title, upsert_match
    from app.scrapers.xmltv import XMLTVScraper
    from app.scrapers.youtube import YouTubeScraper
    from app.scrapers.zerozero import ZeroZeroScraper
    from app.scrapers.news import NewsScraper

    # Priority order:
    #   1. LivemodeTV (YouTube) — free World Cup streams, highest priority
    #   2. Sport TV / DAZN / BTV / RTP / SIC / TVI / V+ — main broadcasters ingested via unified EPG XML
    #   3. ZeroZero — complementary future match schedules and streaming-only events
    #   4. NewsScraper — AI-driven sports announcements
    scrapers = [
        YouTubeScraper(),     # P1: LivemodeTV — free streams
        XMLTVScraper(),       # P2: XMLTV — Benfica TV, DAZN, RTP, SIC, TVI, V+ TVI, Sport TV
        ZeroZeroScraper(),    # P3: ZeroZero — complementary guides
    ]
    if settings.gemini_enabled:
        scrapers.append(NewsScraper())

    total_raw = 0
    total_processed = 0
    total_filtered = 0

    for scraper in scrapers:
        try:
            logger.info(f"Running scraper: {scraper.name}")
            raw_events = await scraper.fetch_schedule()
            total_raw += len(raw_events)

            for event in raw_events:
                if not should_include(event.title, event.competition, event.extra):
                    total_filtered += 1
                    continue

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
                        source=scraper.name,
                        sport=sport,
                        gender=gender,
                        stream_url=stream_url,
                        description=event.extra.get("description") if event.extra else None,
                        extra=event.extra,
                    )
                    total_processed += 1
                except Exception as e:
                    logger.error(f"Upsert error [{scraper.name}]: {e}")

        except Exception as e:
            logger.error(f"Scraper {scraper.name} failed: {e}")

    # Resolve any newly encountered competition categories via Gemini
    try:
        from app.competition_classifier import resolve_pending_competitions
        await resolve_pending_competitions()
    except Exception as e:
        logger.error(f"Failed to resolve pending competitions: {e}")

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
