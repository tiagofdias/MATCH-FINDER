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


def deduplicate_matches(matches: list) -> list:
    """
    Final safety-net deduplication pass on exported matches.
    Ensures:
    1. Rejects matches where home_team == away_team.
    2. Merges duplicate matches (same teams, fuzzy team names, or alias match) within 10 days.
    3. Strict Single-Match-Per-Team-Per-Day Validation: No team can play more than 1 match on the same calendar date.
       If a team appears in 2 matches on the same date, they are merged or deduplicated.
    """
    from app.normalizer import clean_team_name_for_matching, get_source_priority, are_teams_similar

    # First pass: reject same-team matches
    valid = []
    for m in matches:
        h_clean = clean_team_name_for_matching(m["home_team"])
        a_clean = clean_team_name_for_matching(m["away_team"])
        if not h_clean or not a_clean or h_clean == a_clean:
            logger.warning(
                f"Dedup: Removed invalid/same-team match: '{m['home_team']}' vs '{m['away_team']}'"
            )
            continue
        valid.append(m)

    # Second pass: merge duplicate matches
    deduped = []
    used = set()  # indices already merged

    for i, m1 in enumerate(valid):
        if i in used:
            continue

        h1 = clean_team_name_for_matching(m1["home_team"])
        a1 = clean_team_name_for_matching(m1["away_team"])
        dt1 = datetime.fromisoformat(m1["kickoff_time"])

        best = m1
        for j, m2 in enumerate(valid[i + 1 :], start=i + 1):
            if j in used:
                continue

            h2 = clean_team_name_for_matching(m2["home_team"])
            a2 = clean_team_name_for_matching(m2["away_team"])

            # Must be same sport and gender
            if m1.get("sport") != m2.get("sport") or m1.get("gender") != m2.get("gender"):
                continue

            dt2 = datetime.fromisoformat(m2["kickoff_time"])
            time_diff_sec = abs((dt1 - dt2).total_seconds())

            # Check if matchups represent the same match:
            # 1. Exact match of cleaned team sets
            # 2. Fuzzy match of team pairs
            is_same_matchup = False
            if {h1, a1} == {h2, a2}:
                is_same_matchup = True
            elif (are_teams_similar(h1, h2) and are_teams_similar(a1, a2)) or (are_teams_similar(h1, a2) and are_teams_similar(a1, h2)):
                is_same_matchup = True

            # Check for same calendar day team collision (e.g. Palmeiras playing twice on same day)
            date1 = dt1.strftime("%Y-%m-%d")
            date2 = dt2.strftime("%Y-%m-%d")
            is_same_day = (date1 == date2) or (time_diff_sec <= 14 * 3600)
            has_shared_team = bool({h1, a1} & {h2, a2})

            if not is_same_matchup and not (is_same_day and has_shared_team):
                continue

            if time_diff_sec > 10 * 24 * 3600:
                continue

            # Duplicate or same-day team collision found — merge into a single match!
            used.add(j)

            # Choose cleanest display names (longer, more complete name)
            if len(m2["home_team"]) > len(best["home_team"]) and not m2["home_team"].isupper():
                best["home_team"] = m2["home_team"]
            if len(m2["away_team"]) > len(best["away_team"]) and not m2["away_team"].isupper():
                best["away_team"] = m2["away_team"]

            is_earlier = dt2 < dt1
            earlier_time = m2["kickoff_time"] if is_earlier else best["kickoff_time"]
            is_replay_merge = time_diff_sec > 3 * 3600
            dt1 = min(dt1, dt2)

            if is_replay_merge and not (is_same_day and not is_same_matchup):
                if is_earlier:
                    best = m2
            else:
                best_prio = get_source_priority(best.get("source"))
                m2_prio = get_source_priority(m2.get("source"))

                if m2_prio > best_prio or (
                    m2_prio == best_prio and len(m2.get("channels", [])) > len(best.get("channels", []))
                ):
                    merged_channels = list(
                        dict.fromkeys(m2.get("channels", []) + best.get("channels", []))
                    )
                    m2["channels"] = merged_channels
                    best = m2
                else:
                    merged_channels = list(
                        dict.fromkeys(best.get("channels", []) + m2.get("channels", []))
                    )
                    best["channels"] = merged_channels

            best["kickoff_time"] = earlier_time
            logger.info(
                f"Dedup: Merged duplicate/same-day team match: '{m2['home_team']}' vs '{m2['away_team']}' into '{best['home_team']}' vs '{best['away_team']}'"
            )

        deduped.append(best)

    removed = len(matches) - len(deduped)
    if removed > 0:
        logger.info(f"Dedup: Removed {removed} duplicate/invalid matches")

    return deduped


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
    
    # Load competition map for on-the-fly standardization of legacy/loaded matches
    from app.competition_classifier import load_competition_map
    comp_map = load_competition_map()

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

            comp_clean = m.competition
            if m.competition in comp_map:
                val = comp_map[m.competition]
                comp_clean = val.get("pt") if isinstance(val, dict) else val

            match_dict = {
                "id": m.id,
                "home_team": m.home_team,
                "away_team": m.away_team,
                "kickoff_time": kickoff_utc.isoformat(),
                "channels": channels,
                "competition": comp_clean,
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
    
    # Final safety-net deduplication pass
    exported_matches = deduplicate_matches(exported_matches)
    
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
    
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(payload, f, ensure_ascii=False, indent=2)
        
    logger.info(f"Successfully exported {total} matches in {len(groups)} date groups to: {output_path}")

    # Scrape and export newspapers
    try:
        await scrape_and_export_newspapers()
    except Exception as n_err:
        logger.error(f"Failed to scrape and export newspapers: {n_err}")


async def scrape_and_export_newspapers():
    import urllib.parse
    import re
    from bs4 import BeautifulSoup
    import httpx
    
    logger.info("Scraping newspaper front pages across all categories from SAPO...")
    categories = [
        {"id": "desporto", "name": "Desporto", "url": "https://sapo.pt/noticias/jornais/desporto"},
        {"id": "nacional", "name": "Nacional", "url": "https://sapo.pt/noticias/jornais/nacional"},
        {"id": "economia", "name": "Economia", "url": "https://sapo.pt/noticias/jornais/economia"},
        {"id": "revistas", "name": "Revistas", "url": "https://sapo.pt/noticias/jornais/revistas"},
        {"id": "internacional", "name": "Internacional", "url": "https://sapo.pt/noticias/jornais/internacional"},
        {"id": "local", "name": "Local", "url": "https://sapo.pt/noticias/jornais/local"},
    ]
    
    headers = {
        "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
    }
    
    output_dir = os.path.abspath(os.path.join(os.path.dirname(__file__), "../frontend/public"))
    output_path = os.path.join(output_dir, "newspapers.json")
    
    existing_data = defaultdict(list)
    if os.path.exists(output_path):
        try:
            with open(output_path, "r", encoding="utf-8") as f:
                raw_existing = json.load(f)
                for date_k, items in raw_existing.items():
                    existing_data[date_k] = items
        except Exception as e:
            logger.warning(f"Could not load existing newspapers.json: {e}")

    def slugify(text, extra=""):
        if not text:
            return ""
        raw = text.strip()
        if raw == "Récord" or "record-1845" in extra or "record-mexico" in extra:
            return "record-mexico"
        if raw == "Record" or "record-4139" in extra:
            return "record"

        text = raw.lower()
        import unicodedata
        text = unicodedata.normalize('NFD', text).encode('ascii', 'ignore').decode('utf-8')
        return re.sub(r'[^a-z0-9]+', '-', text).strip('-')

    async with httpx.AsyncClient() as client:
        for cat in categories:
            try:
                logger.info(f"Scraping category: {cat['name']}")
                response = await client.get(cat["url"], headers=headers, timeout=15)
                if response.status_code == 200:
                    soup = BeautifulSoup(response.text, "html.parser")
                    articles = soup.find_all("article", class_="article-newspaper")
                    
                    for article in articles:
                        trigger = article.find("a", class_="trigger")
                        title = None
                        date_str = None
                        pic_url = None
                        
                        if trigger:
                            title = trigger.get("data-title")
                            date_str = trigger.get("data-date")
                            href = trigger.get("href", "")
                            if "pic=" in href:
                                parsed = urllib.parse.urlparse(href)
                                params = urllib.parse.parse_qs(parsed.query)
                                if "pic" in params and params["pic"]:
                                    pic_url = params["pic"][0]
                            elif href:
                                pic_url = href

                        h3 = article.find("h3")
                        if not title and h3:
                            title = h3.get_text(strip=True)

                        p = article.find("p")
                        if not date_str and p:
                            date_str = p.get_text(strip=True)

                        img = article.find("img")
                        if not pic_url and img:
                            pic_url = img.get("src") or img.get("data-src")

                        if not title or not date_str or not pic_url:
                            continue

                        if pic_url.startswith("http://"):
                            pic_url = pic_url.replace("http://", "https://")

                        try:
                            d_parts = date_str.strip().split("/")
                            iso_date = f"{d_parts[2]}-{d_parts[1]}-{d_parts[0]}"
                        except Exception:
                            continue

                        slug = slugify(title, str(trigger) if trigger else "")
                        thumb_url = f"https://thumbs.web.sapo.io/?pic={urllib.parse.quote(pic_url)}&W=400&delay_optim=1&webp=1"

                        cover_obj = {
                            "name": title,
                            "slug": slug,
                            "image": thumb_url,
                            "original_image": pic_url,
                            "date": iso_date,
                            "category": cat["id"]
                        }

                        day_list = existing_data[iso_date]
                        idx = next((i for i, item in enumerate(day_list) if item.get("slug") == slug), -1)
                        if idx >= 0:
                            day_list[idx] = cover_obj
                        else:
                            day_list.append(cover_obj)
            except Exception as cat_err:
                logger.error(f"Failed to scrape category {cat['name']}: {cat_err}")

    sorted_data = {}
    for d_k in sorted(existing_data.keys(), reverse=True):
        sorted_data[d_k] = existing_data[d_k]
        
    os.makedirs(output_dir, exist_ok=True)
    with open(output_path, "w", encoding="utf-8") as f:
        json.dump(sorted_data, f, ensure_ascii=False, indent=2)
        
    logger.info(f"Successfully exported newspaper archive across all categories to {output_path}")


if __name__ == "__main__":
    asyncio.run(main())
