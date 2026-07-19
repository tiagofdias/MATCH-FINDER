import os
import json
import logging
from pathlib import Path
import httpx
from app.config import settings

logger = logging.getLogger(__name__)

MAP_FILE_PATH = Path(__file__).resolve().parent.parent / "data" / "competition_map.json"

_competition_map = None
_pending_unresolved = set()
_scrape_cycle_raw_competitions = {}  # match_hash -> raw_competition

def load_competition_map():
    """Load the competition map from the JSON file into memory."""
    global _competition_map
    if _competition_map is not None:
        return _competition_map

    if MAP_FILE_PATH.exists():
        try:
            with open(MAP_FILE_PATH, "r", encoding="utf-8") as f:
                _competition_map = json.load(f)
            logger.info(f"Loaded {len(_competition_map)} competition mappings from JSON cache.")
        except Exception as e:
            logger.error(f"Failed to load competition map JSON: {e}")
            _competition_map = {}
    else:
        # Create directory if it doesn't exist
        MAP_FILE_PATH.parent.mkdir(parents=True, exist_ok=True)
        _competition_map = {}
        save_competition_map()

    return _competition_map

def save_competition_map():
    """Save the in-memory competition map back to the JSON file."""
    global _competition_map
    if _competition_map is None:
        return
    try:
        with open(MAP_FILE_PATH, "w", encoding="utf-8") as f:
            json.dump(_competition_map, f, ensure_ascii=False, indent=2)
        logger.info(f"Saved {len(_competition_map)} competition mappings to JSON cache.")
    except Exception as e:
        logger.error(f"Failed to save competition map JSON: {e}")

def classify_competition(raw_name: str | None) -> str | None:
    """
    Check the JSON cache for the raw competition name.
    If found, return the cached Portuguese standardized name.
    If not, queue it for Gemini resolution and return the fallback rule-based normalized name.
    """
    if not raw_name:
        return None
    
    raw_name_stripped = raw_name.strip()
    if not raw_name_stripped:
        return None

    comp_map = load_competition_map()
    if raw_name_stripped in comp_map:
        val = comp_map[raw_name_stripped]
        if isinstance(val, dict):
            return val.get("pt", raw_name_stripped)
        return val

    # Queue for Gemini
    if settings.gemini_enabled:
        _pending_unresolved.add(raw_name_stripped)

    # Fallback to local rule-based normalizer immediately
    from app.normalizer import normalize_competition_name
    return normalize_competition_name(raw_name_stripped)

def register_match_raw_competition(match_hash: str, raw_competition: str):
    """Register the raw competition name associated with a match hash for post-scrape updates."""
    if match_hash and raw_competition:
        _scrape_cycle_raw_competitions[match_hash] = raw_competition.strip()

async def resolve_pending_competitions():
    """
    Batch resolve all pending unresolved competition strings via Gemini,
    update the JSON cache, and refresh the competition names of matches upserted
    during the current scrape cycle.
    """
    global _competition_map, _pending_unresolved, _scrape_cycle_raw_competitions
    
    if not _pending_unresolved:
        logger.info("Competition Classifier: No new pending competition categories to resolve.")
        _scrape_cycle_raw_competitions.clear()
        return

    if not settings.gemini_enabled:
        logger.warning("Competition Classifier: Gemini is not enabled. Skipping batch resolution.")
        _pending_unresolved.clear()
        _scrape_cycle_raw_competitions.clear()
        return

    pending_list = sorted(list(_pending_unresolved))
    logger.info(f"Competition Classifier: Sending {len(pending_list)} new competition categories to Gemini for classification...")

    prompt = f"""You are a sports television guide assistant.
Standardize the following list of messy, raw sports competition strings (often extracted from TV EPGs or scraped guides) into clean, concise, user-friendly category names in both Portuguese ("pt") and English ("en").

Rules:
1. Strip all seasons, years, dates (e.g., "2025-26", "2026").
2. Strip matchdays, stages, rounds, or broadcast metadata (e.g., "Md30", "16-Avos Final", "Jornada 5", "Direto", "Repetido").
3. Group variations of the same tournament. E.g., "UEFA Champions League 2025/26" and "Champions League" should both map to "UEFA Champions League" for both languages.
4. For friendly matches/pre-season tournaments, map them to "Jogo Particular" ("pt") and "Friendly Match" ("en") if they are simple friendly matches, or keep the clean tournament name (e.g., "Troféu do Algarve").
5. Crucial rule: Strings containing pre-eliminatory or qualifying qualifiers (e.g., "PRÉ", "Pré-eliminatória", "Qual.", "Qualif.", "Qualificação") are NOT friendly matches ("Jogo Particular"). Standardize them to the parent tournament they belong to (e.g., "UEFA Champions League", "UEFA Europa League", "UEFA Conference League") and remove the qualifying stage suffix.
6. Return a JSON object where the keys are the raw strings exactly as provided, and the values are objects with "pt" and "en" keys containing the standardized translations.

Raw competition strings to process:
{json.dumps(pending_list, indent=2)}

Output MUST be a single, valid JSON object mapping raw strings to objects containing both the Portuguese ("pt") and English ("en") standardized translations.
Example Output:
{{
  "La Liga EA Sports 2025-26": {{
    "pt": "La Liga",
    "en": "La Liga"
  }},
  "Taça de Portugal 2025-26 - Final": {{
    "pt": "Taça de Portugal",
    "en": "Portuguese Cup"
  }},
  "Mundial 2026 - 16-Avos Final": {{
    "pt": "Mundial 2026",
    "en": "World Cup 2026"
  }},
  "TWENTE X FERENCVÁROS - 2º PRÉ": {{
    "pt": "UEFA Europa League",
    "en": "UEFA Europa League"
  }}
}}

Do not write any commentary, explanations, markdown wrappers, or code blocks. Return only the raw JSON.
"""

    gemini_url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key={settings.GEMINI_API_KEY}"
    payload = {
        "contents": [{
            "parts": [{
                "text": prompt
            }]
        }],
        "generationConfig": {
            "responseMimeType": "application/json",
            "temperature": 0.1
        }
    }

    try:
        async with httpx.AsyncClient() as client:
            res = await client.post(gemini_url, json=payload, timeout=25)
            if res.status_code != 200:
                logger.error(f"Competition Classifier: Gemini API Error (status {res.status_code}): {res.text}")
                return

            response_json = res.json()
            candidates = response_json.get("candidates", [])
            if not candidates:
                logger.error("Competition Classifier: No candidates returned from Gemini API.")
                return

            text_content = candidates[0].get("content", {}).get("parts", [{}])[0].get("text", "").strip()
            if not text_content:
                logger.error("Competition Classifier: Gemini API returned empty text content.")
                return

            new_mappings = json.loads(text_content)
            if not isinstance(new_mappings, dict):
                logger.error(f"Competition Classifier: Expected dictionary from Gemini, got {type(new_mappings)}")
                return

            # Update cache and save to disk
            comp_map = load_competition_map()
            updated_count = 0
            for raw, clean_dict in new_mappings.items():
                if raw and isinstance(clean_dict, dict) and "pt" in clean_dict and "en" in clean_dict:
                    comp_map[raw] = {
                        "pt": clean_dict["pt"].strip(),
                        "en": clean_dict["en"].strip()
                    }
                    updated_count += 1

            if updated_count > 0:
                save_competition_map()

            # Update the matches currently stored in memory with the PT name
            from app.models import MATCHES
            match_update_count = 0
            for match_hash, raw_comp in _scrape_cycle_raw_competitions.items():
                if raw_comp in comp_map:
                    resolved_val = comp_map[raw_comp]
                    resolved_comp_pt = resolved_val.get("pt") if isinstance(resolved_val, dict) else resolved_val
                    if match_hash in MATCHES:
                        match = MATCHES[match_hash]
                        if match.competition != resolved_comp_pt:
                            match.competition = resolved_comp_pt
                            match_update_count += 1

            logger.info(
                f"Competition Classifier: Successfully resolved {updated_count} categories. "
                f"Updated {match_update_count} active matches in memory."
            )

    except Exception as e:
        logger.error(f"Competition Classifier: Failed during resolution cycle: {e}")
    finally:
        # Clear collections for the next cycle
        _pending_unresolved.clear()
        _scrape_cycle_raw_competitions.clear()
