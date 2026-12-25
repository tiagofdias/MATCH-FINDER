"""
ONDEBOLA — Scheduler.

Uses APScheduler to run scraping jobs at configured times.
Default: 06:00 and 12:00 daily.
"""

import asyncio
import logging
import copy
import threading
from datetime import datetime

from apscheduler.schedulers.background import BackgroundScheduler
from apscheduler.triggers.cron import CronTrigger

from app.config import settings

logger = logging.getLogger(__name__)

_scheduler: BackgroundScheduler | None = None
_cycle_lock = threading.Lock()
# Official streams found by the last cycle. The TV guide fallback reuses them, so YouTube's quota is spent once.
STREAM_SOURCES = {'rtp', 'rtp_youtube', 'youtube'}
LAST_STREAMS = []
LAST_DAZN = []  # DAZN's own listings, which say what each game needs (app/free_offers.py).


async def _run_scrape_cycle():
    # Build away from the dictionary read by the API. Publish only after the
    # SQLite transaction succeeds, and never run overlapping refreshes.
    if not _cycle_lock.acquire(blocking=False):
        return {'status': 'already_running'}
    from app import models, normalizer
    original = models.MATCHES
    with models.CACHE_LOCK:
        normalizer.MATCHES = copy.deepcopy(original)
    for match in normalizer.MATCHES.values():
        match.kickoff_verified = False
        match.classification_verified = False
        match.set_channels([])
        match.broadcast_urls = {}
        match.broadcast_start_times = {}
        match.stream_url = None
        match.broadcast_evidence = []
    try:
        result = await _collect_schedule()
        claims = result.pop('_claims')
        if not any(match.kickoff_verified and match.classification_verified and match.channels for match in normalizer.MATCHES.values()):
            logger.warning('No accepted events; retaining the previous published schedule')
            return {**result, 'status': 'retained_previous'}
        from app.schedule_store import publish
        publish(normalizer.MATCHES.values(), claims)
        with models.CACHE_LOCK:
            original.clear()
            original.update(normalizer.MATCHES)
            models.LAST_UPDATE = datetime.now().astimezone()
        return result
    finally:
        normalizer.MATCHES = original
        _cycle_lock.release()


async def _collect_schedule():
    """
    Execute a full scrape → filter → normalize → upsert cycle.
    Runs all enabled scrapers and processes their output.
    """
    from app.filtering import should_include
    from app.normalizer import parse_teams_from_title, upsert_match
    from app.scrapers.xmltv import XMLTVScraper
    from app.scrapers.youtube import YouTubeScraper, RTPYouTubeScraper
    from app.scrapers.rtp import RTPScraper
    from app.scrapers.zerozero import ZeroZeroScraper
    from app.scrapers.dazn import DAZNScraper

    # Verify fixtures first, then enrich them from free broadcaster schedules.
    scrapers = [
        ZeroZeroScraper(),    # Verified fixture categories before broadcast enrichment.
        RTPYouTubeScraper(),
        RTPScraper(),
        DAZNScraper(),        # DAZN's own guide: confirms "on DAZN", not the channel number.
        YouTubeScraper(),     # P1: LivemodeTV — free streams
        XMLTVScraper(),       # P2: XMLTV — Benfica TV, DAZN, RTP, SIC, TVI, V+ TVI, Sport TV
    ]
    # Broadcast and category decisions never depend on paid AI services.

    total_raw = 0
    total_processed = 0
    total_filtered = 0
    errors = 0
    accepted_channels = {}
    claims = []
    LAST_STREAMS.clear()
    LAST_DAZN.clear()

    for scraper in scrapers:
        try:
            logger.info(f"Running scraper: {scraper.name}")
            raw_events = await scraper.fetch_schedule()
            total_raw += len(raw_events)
            if scraper.name in STREAM_SOURCES:
                LAST_STREAMS.extend(raw_events)
            if scraper.name == 'dazn':
                LAST_DAZN.extend(raw_events)

            for event in raw_events:
                extra = event.extra or {}
                evidence = dict(source=scraper.name, source_url=extra.get('source_url') or extra.get('url'),
                    programme=event.title, original_row=extra.get('original_row'),
                    programme_type=extra.get('programme_type', 'live_programme'),
                    fixture_source=extra.get('kickoff_source_url') or extra.get('fixture_url'),
                    description=extra.get('description'), subtitle=extra.get('sub_title'),
                    channel=event.channel, territory='PT',
                    broadcast_start=extra.get('broadcast_start_time') or event.start_time.isoformat(),
                    checked_at=datetime.now().astimezone().isoformat(), status='rejected_programme')
                claims.append(evidence)
                if not should_include(event.title, event.competition, event.extra):
                    total_filtered += 1
                    continue
                if not evidence['source_url']:
                    evidence['status'] = 'missing_source_url'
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
                    evidence['status'] = 'unmatched_teams'
                    total_filtered += 1
                    continue
                home, away = teams

                from app.normalizer import detect_sport_and_gender, AmbiguousFixture
                from app.kickoff import detect_squad
                sport, gender = detect_sport_and_gender(event.title, event.competition)
                squad = detect_squad(event.title, event.competition, (event.extra or {}).get('squad_hint'))
                if (event.extra or {}).get('kickoff_verified'):
                    # A sport/gender default must never override fixture metadata.
                    if not event.extra.get('classification_verified'):
                        evidence['status'] = 'unverified_category'
                        total_filtered += 1
                        continue
                    sport, gender = event.extra['sport'], event.extra['gender']
                    squad = event.extra.get('squad')
                stream_url = event.extra.get("url") if event.extra else None

                try:
                    match = await upsert_match(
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
                        squad=squad,
                    )
                    if match is not None and scraper.name != 'news':
                        from app.normalizer import normalize_channel_name
                        accepted_channels.setdefault(match.id, set()).add(normalize_channel_name(event.channel))
                        evidence.update(status='accepted', fixture_id=match.id,
                            fixture_source=match.kickoff_source_url, sport=match.sport, gender=match.gender,
                            competition=match.competition)
                        total_processed += 1
                    else:
                        evidence['status'] = 'unmatched_fixture'
                except AmbiguousFixture:
                    evidence['status'] = 'ambiguous_fixture'
                    total_filtered += 1
                except Exception as e:
                    errors += 1
                    logger.error(f"Upsert error [{scraper.name}]: {e}")

        except Exception as e:
            errors += 1
            logger.error(f"Scraper {scraper.name} failed: {e}")

    # A previous export is not evidence that a channel broadcasts this match.
    from app.normalizer import MATCHES
    from app.broadcast_policy import review_claims
    from app.scrapers.uefa import cross_check_uefa
    try:
        # Official UEFA kickoff/age before channel collisions are judged on kickoff times.
        await cross_check_uefa(MATCHES.values(), claims)
    except Exception as e:
        errors += 1
        logger.error(f"UEFA cross-check failed: {e}")
    accepted_channels = review_claims(MATCHES.values(), claims)
    for match in MATCHES.values():
        current = accepted_channels.get(match.id, set())
        match.set_channels([ch for ch in match.channels if ch in current])
        match.broadcast_urls = {ch: url for ch, url in match.broadcast_urls.items() if ch in current}
        match.broadcast_start_times = {ch: time for ch, time in match.broadcast_start_times.items() if ch in current}
        match.broadcast_evidence = [claim for claim in claims if claim.get('fixture_id') == match.id
                                    and claim['status'] in ('accepted', 'kickoff_corrected', 'squad_corrected')]
        if match.stream_url and match.stream_url not in match.broadcast_urls.values():
            match.stream_url = None

    logger.info(
        f"Scrape cycle complete: "
        f"{total_raw} raw → {total_filtered} filtered out → {total_processed} processed"
    )
    return {'status': 'completed', 'raw_events': total_raw, 'processed': total_processed,
            'filtered_out': total_filtered, 'errors': errors, '_claims': claims}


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
