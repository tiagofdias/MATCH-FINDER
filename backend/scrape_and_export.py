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

# Add backend directory to path so imports work correctly
sys.path.insert(0, os.path.abspath(os.path.dirname(__file__)))

from app.scheduler import _run_scrape_cycle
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
        from app.normalizer import compute_match_hash
        
        count = 0
        for group in data.get("groups", []):
            for m in group.get("matches", []):
                # Parse datetime from ISO string
                kickoff_time = datetime.fromisoformat(m["kickoff_time"])
                if kickoff_time.tzinfo is not None:
                    kickoff_time = kickoff_time.astimezone(timezone.utc).replace(tzinfo=None)
                    
                match_hash = compute_match_hash(m["home_team"], m["away_team"], kickoff_time)
                
                match_obj = Match(
                    home_team=m["home_team"],
                    away_team=m["away_team"],
                    kickoff_time=kickoff_time,
                    channels=m["channels"],
                    competition=m.get("competition"),
                    status=m.get("status", "scheduled"),
                    source=m.get("source", "loaded"),
                    match_hash=match_hash,
                    sport=m.get("sport", "Futebol"),
                    gender=m.get("gender", "Masculino"),
                    stream_url=m.get("stream_url"),
                    stadium=m.get("stadium"),
                )
                match_obj.id = m["id"]
                MATCHES[match_hash] = match_obj
                count += 1
        logger.info(f"Loaded {count} existing matches from {output_path}")
    except Exception as e:
        logger.error(f"Failed to load existing matches: {e}")


async def main():
    logger.info("Starting scrape and export cycle...")
    
    # Load existing matches to preserve lookahead data
    load_existing_matches()
    
    # Run EPG and YouTube scrapers
    await _run_scrape_cycle()
    
    now = datetime.utcnow()
    # Export matches starting from 3 hours ago, up to 30 days in advance
    cutoff = now + timedelta(days=30)
    
    exported_matches = []
    for m in MATCHES.values():
        # Convert offset-naive datetime to UTC-aware datetime
        kickoff_utc = m.kickoff_time.replace(tzinfo=timezone.utc) if m.kickoff_time.tzinfo is None else m.kickoff_time
        if (m.kickoff_time >= now - timedelta(hours=3)) and (m.kickoff_time <= cutoff):
            channels = m.get_channels()
            # Normalize Livemode to LivemodeTV and strip incorrect DAZN listings from World Cup games
            channels = [c if c != "Livemode" else "LivemodeTV" for c in channels]
            is_wc = "mundial" in (m.competition or "").lower() or "world cup" in (m.competition or "").lower()
            if is_wc:
                channels = [c for c in channels if "DAZN" not in c.upper()]

            match_dict = {
                "id": m.id,
                "home_team": m.home_team,
                "away_team": m.away_team,
                "kickoff_time": kickoff_utc.isoformat(),
                "channels": channels,
                "competition": m.competition,
                "status": m.status,
                "source": m.source,
                "sport": m.sport,
                "gender": m.gender,
                "stream_url": getattr(m, 'stream_url', None),
                "stadium": getattr(m, 'stadium', None),
            }
            exported_matches.append(match_dict)
            

            
    # Sort matches chronologically before grouping
    exported_matches.sort(key=lambda x: x["kickoff_time"])
    
    groups = group_by_date(exported_matches)
    total = sum(len(g["matches"]) for g in groups)
    
    payload = {
        "total": total,
        "groups": groups,
        "last_update": datetime.now(timezone.utc).isoformat(),
    }
    
    # Write to frontend/public/matches.json
    output_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "../frontend/public"))
    os.makedirs(output_dir, exist_ok=True)
    output_path = os.path.join(output_dir, "matches.json")
    
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
        
    logger.info(f"Successfully exported {total} matches in {len(groups)} date groups to: {output_path}")


if __name__ == "__main__":
    asyncio.run(main())
