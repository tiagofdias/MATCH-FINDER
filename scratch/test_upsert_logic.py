import asyncio
import logging
from datetime import datetime, timezone
from app.models import MATCHES
from app.normalizer import upsert_match

logging.basicConfig(level=logging.INFO)

async def test():
    # 1. Clear database
    MATCHES.clear()
    
    # 2. Simulate EPG scrapers finding the match on Sport TV 1, Sport TV 5 and SIC
    time_22h = datetime(2026, 7, 11, 21, 0, tzinfo=timezone.utc) # 21:00 UTC (22:00 WEST)
    
    print("\n1. Simulating EPG inputs (XMLTV)...")
    await upsert_match(
        session=None,
        home_team="Inglaterra",
        away_team="Noruega",
        kickoff_time=time_22h,
        channel="SPORT TV 1",
        competition="Mundial 2026",
        source="xmltv"
    )
    await upsert_match(
        session=None,
        home_team="Inglaterra",
        away_team="Noruega",
        kickoff_time=time_22h,
        channel="SPORT TV 5",
        competition="Mundial 2026",
        source="xmltv"
    )
    await upsert_match(
        session=None,
        home_team="Inglaterra",
        away_team="Noruega",
        kickoff_time=time_22h,
        channel="SIC",
        competition="Mundial 2026",
        source="xmltv"
    )
    
    # Print match state
    match_hash = list(MATCHES.keys())[0]
    print(f"Match after EPG: {MATCHES[match_hash].home_team} vs {MATCHES[match_hash].away_team}")
    print(f"Channels: {MATCHES[match_hash].channels}")
    print(f"Source: {MATCHES[match_hash].source}")
    
    # 3. Simulate News scraper finding it on RTP, SIC, TVI
    print("\n2. Simulating News inputs (News)...")
    await upsert_match(
        session=None,
        home_team="Inglaterra",
        away_team="Noruega",
        kickoff_time=time_22h,
        channel="RTP",
        competition="Mundial 2026",
        source="news"
    )
    await upsert_match(
        session=None,
        home_team="Inglaterra",
        away_team="Noruega",
        kickoff_time=time_22h,
        channel="SIC",
        competition="Mundial 2026",
        source="news"
    )
    await upsert_match(
        session=None,
        home_team="Inglaterra",
        away_team="Noruega",
        kickoff_time=time_22h,
        channel="TVI",
        competition="Mundial 2026",
        source="news"
    )
    
    print("\nMatch after News merge:")
    print(f"Channels: {MATCHES[match_hash].channels}")

if __name__ == "__main__":
    asyncio.run(test())
