import os
import sys
from pathlib import Path
import asyncio
import logging

# Ensure project root is in sys.path
project_root = Path(__file__).resolve().parent.parent / "backend"
sys.path.insert(0, str(project_root))

# Set test environment key if not set
if not os.environ.get("GEMINI_API_KEY"):
    os.environ["GEMINI_API_KEY"] = "AQ.Ab8RN6KWPWvpQ4MN28aL56az7uMJAdSX4u6_cGy9pUSLR_KrCQ"

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("test_classifier")

from app.config import settings
from app.models import MATCHES, Match
from app.normalizer import upsert_match
from app.competition_classifier import (
    load_competition_map,
    classify_competition,
    resolve_pending_competitions,
    MAP_FILE_PATH,
)
from datetime import datetime

async def test_pipeline():
    logger.info("Starting competition classifier pipeline verification...")

    # Ensure clean state: remove existing mapping if it's there or load current
    comp_map = load_competition_map()
    test_raw_key = "Campeonato de Elite de Futebol de Praia Feminino 2026 - Fase de Grupos"
    
    # 1. Remove from cache if already exists from a previous run
    if test_raw_key in comp_map:
        logger.info(f"Removing '{test_raw_key}' from cache for fresh test.")
        del comp_map[test_raw_key]
        from app.competition_classifier import save_competition_map
        save_competition_map()

    # 2. Upsert a match with the messy competition name
    # This will trigger classify_competition and queue it for Gemini
    logger.info(f"Upserting test match with competition: '{test_raw_key}'")
    match = await upsert_match(
        session=None,
        home_team="Sporting CP",
        away_team="SL Benfica",
        kickoff_time=datetime.utcnow(),
        channel="Canal 11",
        competition=test_raw_key,
        sport="Futebol de Praia",
        gender="Feminino"
    )
    
    if not match:
        logger.error("Failed to upsert test match.")
        return

    logger.info(f"Upserted match competition: '{match.competition}' (should be fallback rule normalized/raw)")
    initial_comp = match.competition

    # 3. Resolve pending competitions using Gemini
    logger.info("Resolving pending competitions...")
    await resolve_pending_competitions()

    # 4. Verify updates
    updated_comp_map = load_competition_map()
    if test_raw_key in updated_comp_map:
        val = updated_comp_map[test_raw_key]
        if isinstance(val, dict):
            pt_name = val.get("pt")
            en_name = val.get("en")
        else:
            pt_name = val
            en_name = None

        logger.info(f"SUCCESS: Gemini resolved '{test_raw_key}' -> PT: '{pt_name}', EN: '{en_name}'")
        
        # Verify match in memory got updated to PT standardized name
        updated_match = MATCHES.get(match.match_hash)
        if updated_match and updated_match.competition == pt_name:
            logger.info(f"SUCCESS: Match in-memory database updated to: '{updated_match.competition}'")
        else:
            logger.error(f"FAILURE: Match competition was not updated. Expected '{pt_name}', got '{updated_match.competition if updated_match else 'None'}'")
            
        # 5. Run a second upsert of the same messy competition name to test cache hit
        logger.info("Upserting another match with the same competition to test JSON cache hit...")
        match_cached = await upsert_match(
            session=None,
            home_team="FC Porto",
            away_team="SC Braga",
            kickoff_time=datetime.utcnow(),
            channel="Sport TV 1",
            competition=test_raw_key,
            sport="Futebol de Praia",
            gender="Feminino"
        )
        if match_cached and match_cached.competition == pt_name:
            logger.info(f"SUCCESS: Second match immediately mapped from JSON cache to: '{match_cached.competition}'")
        else:
            logger.error(f"FAILURE: Second match did not hit cache. Got: '{match_cached.competition if match_cached else 'None'}'")
    else:
        logger.error(f"FAILURE: '{test_raw_key}' was not found in competition_map.json after resolution.")

if __name__ == "__main__":
    asyncio.run(test_pipeline())
