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


def enrich_channels_from_news(exported_matches):
    """Enrich channels of exported matches using Google News RSS."""
    logger.info("Running local News Channel Enrichment...")
    import urllib.request
    import urllib.parse
    import xml.etree.ElementTree as ET
    from app.filtering import is_channel_allowed_for_competition
    
    query = (
        'livemode OR '
        '("onde ver" OR "transmissão" OR "transmissões" OR "transmite" OR "transmitir" OR "em direto" OR "em directo" OR "canal" OR "dazn" OR "tvi" OR "sport tv" OR "sporttv" OR "sporting tv") '
        '(benfica OR sporting OR porto OR "canal 11") '
        'when:7d'
    )
    encoded_query = urllib.parse.quote(query)
    rss_url = f"https://news.google.com/rss/search?q={encoded_query}&hl=pt-PT&gl=PT&ceid=PT:pt"
    
    req = urllib.request.Request(
        rss_url,
        headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}
    )
    
    news_articles = []
    try:
        with urllib.request.urlopen(req, timeout=10) as response:
            xml_data = response.read()
        root = ET.fromstring(xml_data)
        for item in root.findall('.//item'):
            title = item.find('title').text if item.find('title') is not None else ""
            desc = item.find('description').text if item.find('description') is not None else ""
            news_articles.append((title.lower(), desc.lower()))
    except Exception as e:
        logger.warning(f"Enrichment: Failed to fetch Google News RSS: {e}")
        return

    def team_in_text(team_name, text_lower):
        name_clean = team_name.lower().replace(".", "").replace("-", " ")
        tokens = [t for t in name_clean.split() if len(t) > 2 and t not in ["fc", "sl", "sc", "clube", "deportiva"]]
        if not tokens:
            tokens = [name_clean]
        return any(token in text_lower for token in tokens)

    CHANNEL_MAP = {
        "livemode": "LivemodeTV",
        "btv": "Benfica TV",
        "benfica tv": "Benfica TV",
        "sic": "SIC",
        "tvi": "TVI",
        "rtp": "RTP 1",
        "canal 11": "Canal 11",
        "canal11": "Canal 11",
        "dazn": "DAZN Online",
        "sport tv": "SPORT TV 1",
        "sporttv": "SPORT TV 1",
    }

    enriched_count = 0
    for match in exported_matches:
        home = match["home_team"]
        away = match["away_team"]
        
        # Skip news enrichment if the match has confirmed channels from EPG, YouTube, etc.
        source = match.get("source")
        if source in ("xmltv", "zerozero", "youtube"):
            continue

        for title_lower, desc_lower in news_articles:
            combined_text = f"{title_lower} {desc_lower}"
            
            matched = False
            if team_in_text(home, combined_text) and team_in_text(away, combined_text):
                matched = True
            elif team_in_text(home, combined_text) or team_in_text(away, combined_text):
                # Fallback matching for Benfica, Sporting, Porto when news refers to first official/presentation matches
                teams_text_lower = (home + " " + away).lower()
                is_benfica = team_in_text("benfica", teams_text_lower)
                is_sporting = team_in_text("sporting", teams_text_lower)
                is_porto = team_in_text("porto", teams_text_lower)
                
                if is_benfica and "benfica" in combined_text:
                    if "europa" in combined_text or "primeiro jogo" in combined_text or "jogo oficial" in combined_text:
                        if "gallen" in (home + " " + away).lower() or "europa" in match.get("competition", "").lower():
                            matched = True
                elif is_sporting and "sporting" in combined_text:
                    if "apresentação" in combined_text or "preparação" in combined_text or "treino" in combined_text:
                        matched = True
                elif is_porto and "porto" in combined_text:
                    if "apresentação" in combined_text or "villa" in combined_text:
                        matched = True
            
            if matched:
                original_channels = list(match["channels"])
                for keyword, channel_name in CHANNEL_MAP.items():
                    if keyword in combined_text:
                        # Prevent unauthorized channels based on rights matrix
                        if not is_channel_allowed_for_competition(channel_name, match.get("competition", ""), home):
                            continue
                        if channel_name not in match["channels"]:
                            match["channels"].append(channel_name)
                            enriched_count += 1
                
                if match["channels"] != original_channels:
                    # Apply conflict resolution to resolve FTA and pay-TV exclusives
                    cleaned = []
                    has_fta = False
                    pay_tv_network = None
                    for ch in match["channels"]:
                        ch_upper = ch.upper()
                        is_ch_fta = ch_upper in {"TVI", "SIC", "RTP 1", "RTP 2", "RTP 3", "RTP"}
                        ch_pay_tv = None
                        if "SPORT TV" in ch_upper or "SPORTTV" in ch_upper:
                            ch_pay_tv = "SPORT TV"
                        elif "DAZN" in ch_upper or "ELEVEN" in ch_upper:
                            ch_pay_tv = "DAZN"
                        elif "BENFICA TV" in ch_upper or "BTV" in ch_upper:
                            ch_pay_tv = "BTV"
                            
                        if is_ch_fta:
                            if has_fta:
                                continue
                            has_fta = True
                        elif ch_pay_tv:
                            if pay_tv_network and pay_tv_network != ch_pay_tv:
                                continue
                            pay_tv_network = ch_pay_tv
                        cleaned.append(ch)
                    match["channels"] = cleaned

                if match["channels"] != original_channels:
                    logger.info(f"Enriched channels for {home} vs {away}: {original_channels} -> {match['channels']}")

    logger.info(f"News Channel Enrichment finished. Added {enriched_count} channels.")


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
            
    # Enrich channels from Google News RSS feed
    enrich_channels_from_news(exported_matches)
            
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
