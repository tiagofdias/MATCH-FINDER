"""
ONDEBOLA — CLI Scraper & JSON Exporter.
Runs a full scrape cycle and writes the matches database to a static JSON file
for decoupled/Jamstack deployment.
"""

import os
import sys
import asyncio
import json
import logging
from datetime import datetime, timedelta, timezone
from collections import defaultdict
from pathlib import Path

# Add backend directory to path so imports work correctly
sys.path.insert(0, os.path.abspath(os.path.dirname(__file__)))

from app.scheduler import LAST_DAZN, LAST_STREAMS, _run_scrape_cycle
from app.models import MATCHES
from app.config import settings

# Configure logging
logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(name)s] %(levelname)s: %(message)s",
    datefmt="%Y-%m-%d %H:%M:%S",
)
logger = logging.getLogger("ondebola.exporter")


def group_by_date(matches: list) -> list:
    """Group matches by date and sort chronologically."""
    groups = defaultdict(list)

    for match in matches:
        # Sort match channels to be consistent
        match["channels"] = list(dict.fromkeys(match["channels"]))
        
        # Parse kickoff_time back to datetime to get date key in UTC
        # The kickoff_time is stored in isoformat (e.g. 2026-07-03T19:00:00+00:00)
        dt = datetime.fromisoformat(match["kickoff_time"])
        date_key = dt.strftime("%Y-%m-%d")
        groups[date_key].append(match)

    # Sort each group's matches by kickoff time
    result = []
    for date_key in sorted(groups.keys()):
        group_matches = sorted(groups[date_key], key=lambda m: m["kickoff_time"])
        result.append({
            "date": date_key,
            "matches": group_matches
        })

    return result


def deduplicate_matches(matches: list) -> list:
    """Merge rows of one fixture page; names only pair rows that lack one."""
    from app.normalizer import clean_team_name_for_matching, get_source_priority
    result = []
    for original in matches:
        match = dict(original)
        teams = sorted(clean_team_name_for_matching(match[k]) for k in ('home_team', 'away_team'))
        if not all(teams) or teams[0] == teams[1]:
            continue
        dt = datetime.fromisoformat(match['kickoff_time']).astimezone(timezone.utc)
        url = match.get('kickoff_source_url')
        existing = next((m for m in result if url and m.get('kickoff_source_url') == url), None)
        existing = existing or next((m for m in result
            if not (url and m.get('kickoff_source_url'))
            and sorted(clean_team_name_for_matching(m[k]) for k in ('home_team', 'away_team')) == teams
            and m.get('sport') == match.get('sport') and m.get('gender') == match.get('gender')
            and m.get('squad') == match.get('squad')
            and abs((datetime.fromisoformat(m['kickoff_time']).astimezone(timezone.utc) - dt).total_seconds()) <= 90 * 60), None)
        if existing is None:
            result.append(match)
        else:
            channels = list(dict.fromkeys(existing.get('channels', []) + match.get('channels', [])))
            stream = match.get('stream_url') or existing.get('stream_url')
            urls = {**existing.get('broadcast_urls', {}), **match.get('broadcast_urls', {})}
            starts = {**existing.get('broadcast_start_times', {}), **match.get('broadcast_start_times', {})}
            if (bool(match.get('kickoff_verified')), get_source_priority(match.get('source'))) > (
                    bool(existing.get('kickoff_verified')), get_source_priority(existing.get('source'))):
                existing.update(match)
            existing.update(channels=channels, stream_url=stream, broadcast_urls=urls, broadcast_start_times=starts)
    return result


def load_existing_matches():
    """Load existing matches from the exported JSON to preserve matches between runs."""
    output_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "../frontend/public"))
    output_path = os.path.join(output_dir, "matches.json")
    if not os.path.exists(output_path):
        return
        
    try:
        with open(output_path, "r", encoding="utf-8") as f:
            data = json.load(f)
            
        from app.models import Match, MATCHES
        from app.normalizer import compute_match_hash, fixture_key, normalize_competition_name

        count = 0
        for group in data.get("groups", []):
            for m in group.get("matches", []):
                if m.get("time_basis"):
                    continue  # Rebuilt from the TV guide; it must not compete with a zerozero fixture.
                # Parse datetime from ISO string
                kickoff_time = datetime.fromisoformat(m["kickoff_time"])
                if kickoff_time.tzinfo is not None:
                    kickoff_time = kickoff_time.astimezone(timezone.utc).replace(tzinfo=None)

                # Same fixture page, same key and id: stars survive the refresh.
                match_hash = fixture_key(m.get('kickoff_source_url')) or compute_match_hash(m["home_team"], m["away_team"], kickoff_time) + f"|{m.get('sport', 'Futebol')}|{m.get('gender', 'Masculino')}"
                
                match_obj = Match(
                    home_team=m["home_team"],
                    away_team=m["away_team"],
                    kickoff_time=kickoff_time,
                    # Reconfirm on each refresh; old exports are not fresh evidence.
                    kickoff_verified=False,
                    kickoff_source_url=m.get('kickoff_source_url'),
                    broadcast_start_times={},
                    # Rebuild broadcasters from accepted programmes on every refresh.
                    channels=[],
                    competition=normalize_competition_name(m.get("competition")),
                    status=m.get("status", "scheduled"),
                    source=m.get("source", "loaded"),
                    match_hash=match_hash,
                    sport=m.get("sport", "Futebol"),
                    gender=m.get("gender", "Masculino"),
                    squad=m.get("squad"),
                    stream_url=None,
                    broadcast_urls={},
                    stadium=m.get("stadium"),
                )
                match_obj.id = m["id"]
                MATCHES[match_hash] = match_obj
                count += 1
        logger.info(f"Loaded {count} existing matches from {output_path}")
    except Exception as e:
        logger.error(f"Failed to load existing matches: {e}")


def published_matches():
    """Rows of the current export, verified games included, for the TV guide fallback."""
    path = Path(__file__).resolve().parent.parent / 'frontend' / 'public' / 'matches.json'
    try:
        data = json.loads(path.read_text(encoding='utf-8'))
        return [match for group in data.get('groups', []) for match in group.get('matches', [])]
    except (OSError, ValueError) as exc:
        logger.warning(f'No previous export to keep verified games from: {exc}')
        return []


def drop_violations(matches):
    """Leave out only the rows that break the export rules, so one bad listing cannot block the rest."""
    from test_export_invariants import find_violations
    kept, dropped = [], []
    for match in matches:
        problems = find_violations({'groups': [{'matches': kept + [match]}]})
        if problems:
            dropped.append(f"{match['home_team']} x {match['away_team']}")
            logger.error(f'Left out of the export: {problems}')
        else:
            kept.append(match)
    return kept, dropped


def report_run(outcome, total=0, withheld=(), dropped=(), official=0):
    """Explain the run on the GitHub Actions summary page (the logs of a private repo are
    not visible from outside). Prints a notice when the guide was refreshed and a warning,
    with the likely cause, when the previous guide was kept."""
    from app.scrapers.zerozero import DIAGNOSTICS as zz
    guide = f"{zz.get('guide_ok', 0)}/{zz.get('guide_pages', 0)} guide pages ok (HTTP {zz.get('guide_status', {})}, anti-bot {zz.get('guide_blocked', 0)})"
    fixtures = (f"fixtures verified {zz.get('fixture_verified', 0)}/{zz.get('fixture_pages', 0)}"
                f" (HTTP {zz.get('fixture_status', {})}, anti-bot {zz.get('fixture_blocked', 0)},"
                f" no data {zz.get('fixture_no_data', 0)}, date mismatch {zz.get('fixture_inconsistent', 0)},"
                f" network errors {zz.get('fixture_errors', 0)})")
    detail = f"zerozero: {guide}; {zz.get('rows', 0)} TV rows; {fixtures}"
    if dropped:
        detail += f"; left out for breaking the export rules: {', '.join(dropped)}"
    if withheld:
        detail += f"; withheld, sport or gender unknown: {', '.join(withheld)}"
    if outcome == 'exported':
        line = f"::notice title=Guide refreshed::{total} games exported. {detail}"
    elif outcome == 'exported from TV guide':
        line = f"::warning title=Guide refreshed from the TV guide only::{total} games exported, {official} with the official kickoff and the rest with broadcast times. {detail}"
    else:
        cause = ("zerozero blocked the runner (anti-bot page)" if zz.get('guide_blocked') or zz.get('fixture_blocked')
                 else "zerozero guide pages failed" if not zz.get('guide_ok')
                 else "fixture pages gave no usable data" if not zz.get('fixture_verified')
                 else "fixtures found but none passed the export rules")
        line = f"::warning title=Guide NOT refreshed - previous kept::{outcome}: {cause}. {detail}"
    print(line, flush=True)
    summary = os.environ.get('GITHUB_STEP_SUMMARY')
    if summary:
        with open(summary, 'a', encoding='utf-8') as f:
            f.write("### TV guide\n\n" + f"- Result: **{outcome}** ({total} games)\n" + f"- {detail}\n")


async def main():
    logger.info("Starting scrape and export cycle...")
    
    # Load existing matches to preserve lookahead data
    load_existing_matches()
    
    # Run EPG and YouTube scrapers
    await _run_scrape_cycle()
    
    now = datetime.utcnow()
    # Export matches starting from 3 hours ago, up to 30 days in advance
    cutoff = now + timedelta(days=30)
    
    # Load competition map for on-the-fly standardization of legacy/loaded matches
    from app.competition_classifier import load_competition_map
    comp_map = load_competition_map()

    exported_matches = []
    for m in MATCHES.values():
        if not m.kickoff_verified or not m.classification_verified or not m.kickoff_source_url or not m.channels:
            continue
        # Convert offset-naive datetime to UTC-aware datetime
        kickoff_utc = m.kickoff_time.replace(tzinfo=timezone.utc) if m.kickoff_time.tzinfo is None else m.kickoff_time
        if (m.kickoff_time >= now - timedelta(hours=3)) and (m.kickoff_time <= cutoff):
            channels = m.get_channels()
            # Normalize Livemode to LivemodeTV and strip incorrect DAZN listings from World Cup games
            channels = [c if c != "Livemode" else "LivemodeTV" for c in channels]
            is_wc = "mundial" in (m.competition or "").lower() or "world cup" in (m.competition or "").lower()


            comp_clean = m.competition
            if m.competition in comp_map:
                val = comp_map[m.competition]
                comp_clean = val.get("pt") if isinstance(val, dict) else val

            match_dict = {
                "id": m.id,
                "home_team": m.home_team,
                "away_team": m.away_team,
                "kickoff_time": kickoff_utc.isoformat(),
                "kickoff_verified": True,
                "classification_verified": True,
                "kickoff_source_url": m.kickoff_source_url,
                "channels": channels,
                "broadcast_evidence": m.broadcast_evidence,
                "competition": comp_clean,
                "status": m.status,
                "source": m.source,
                "sport": m.sport,
                "gender": m.gender,
                "squad": m.squad,
                "stream_url": getattr(m, 'stream_url', None),
                "broadcast_urls": getattr(m, 'broadcast_urls', {}),
                "broadcast_start_times": m.broadcast_start_times,
                "stadium": getattr(m, 'stadium', None),
            }
            exported_matches.append(match_dict)
            

            
    # Sort matches chronologically before grouping
    exported_matches.sort(key=lambda x: x["kickoff_time"])
    
    # Final safety-net deduplication pass
    exported_matches = deduplicate_matches(exported_matches)

    outcome, withheld = 'exported', []
    if not exported_matches:
        logger.warning('No verified fixtures; building the schedule from the TV guide')
        from app.tv_guide_fallback import fetch_schedule
        exported_matches, withheld = await fetch_schedule(published_matches(), LAST_STREAMS)
        outcome = 'exported from TV guide'
    if exported_matches:
        from app.free_offers import with_free_offers
        try:
            exported_matches = await with_free_offers(exported_matches, published_matches(), LAST_DAZN)
        except Exception:  # The free labels are an extra: the guide goes out without them.
            logger.exception('Free offers left out')
    exported_matches, dropped = drop_violations(exported_matches)
    
    groups = group_by_date(exported_matches)
    total = sum(len(g["matches"]) for g in groups)
    
    # Build competition translations mapping
    from app.competition_classifier import load_competition_map
    comp_map = load_competition_map()
    translations = {}
    for val in comp_map.values():
        if isinstance(val, dict):
            pt_name = val.get("pt")
            en_name = val.get("en")
            if pt_name and en_name and pt_name != en_name:
                translations[pt_name] = en_name

    payload = {
        "total": total,
        "groups": groups,
        "competition_translations": translations,
        "last_update": datetime.now(timezone.utc).isoformat(),
    }
    
    # Write to frontend/public/matches.json
    output_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "../frontend/public"))
    os.makedirs(output_dir, exist_ok=True)
    output_path = os.path.join(output_dir, "matches.json")
    
    if total == 0:
        logger.error('No games from zerozero or the TV guide; retaining previous export')
        report_run('no verified fixtures', withheld=withheld, dropped=dropped)
        return
    pending_path = output_path + '.pending'
    with open(pending_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
    if '--pending-only' in sys.argv:
        # CI runs backend/test_export_invariants.py on the pending file before it replaces the export.
        logger.info(f"Wrote {total} matches to {pending_path}; awaiting the export invariant check")
        report_run(outcome, total, withheld, dropped, sum(m.get('time_basis') != 'broadcast' for m in exported_matches))
        return
    from test_export_invariants import find_violations
    violations = find_violations(payload)
    if violations:
        for violation in violations:
            logger.error(f"Export invariant: {violation}")
        logger.error('Export invariants failed; retaining previous export')
        report_run('export rules failed', total)
        return
    os.replace(pending_path, output_path)

    logger.info(f"Successfully exported {total} matches in {len(groups)} date groups to: {output_path}")

    # Newspaper refresh is owned by scripts/scrape_all_frontpages.js.
    # Do not overwrite global country metadata with SAPO category-only records.


if __name__ == "__main__":
    asyncio.run(main())
