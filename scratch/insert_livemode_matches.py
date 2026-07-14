import json
import os
import uuid
from datetime import datetime, timezone, timedelta

matches_path = "frontend/public/matches.json"

if not os.path.exists(matches_path):
    print("matches.json not found!")
    exit(1)

with open(matches_path, "r", encoding="utf-8") as f:
    data = json.load(f)

# Define the new matches to insert
# Timezone offset: Lisbon in July/August is UTC+1 (WEST)
new_matches = [
    {
        "home_team": "Standard Liège",
        "away_team": "Juventus",
        "kickoff_time": "2026-07-25T19:00:00+01:00",
        "channels": ["LivemodeTV"],
        "competition": "Jogo Particular",
    },
    {
        "home_team": "Girona",
        "away_team": "Arsenal",
        "kickoff_time": "2026-08-01T19:00:00+01:00",
        "channels": ["LivemodeTV"],
        "competition": "Jogo Particular",
    },
    {
        "home_team": "Mallorca",
        "away_team": "Paris SG",
        "kickoff_time": "2026-08-05T19:00:00+01:00",
        "channels": ["LivemodeTV"],
        "competition": "Jogo Particular",
    },
    {
        "home_team": "Bayern München",
        "away_team": "Aston Villa",
        "kickoff_time": "2026-08-07T13:00:00+01:00",
        "channels": ["LivemodeTV"],
        "competition": "Jogo Particular",
    },
    {
        "home_team": "Dortmund",
        "away_team": "Roma",
        "kickoff_time": "2026-08-15T16:30:00+01:00",
        "channels": ["LivemodeTV"],
        "competition": "Jogo Particular",
    },
    {
        "home_team": "Liverpool",
        "away_team": "Como",
        "kickoff_time": "2026-08-16T18:00:00+01:00",
        "channels": ["LivemodeTV"],
        "competition": "Jogo Particular",
    }
]

# Flatten existing matches to check for duplicates
existing_matches = []
for group in data.get("groups", []):
    existing_matches.extend(group.get("matches", []))

def is_duplicate(m1, m2):
    return (
        m1["home_team"].lower() == m2["home_team"].lower() and
        m1["away_team"].lower() == m2["away_team"].lower() and
        m1["kickoff_time"][:16] == m2["kickoff_time"][:16]
    )

added_count = 0
for nm in new_matches:
    duplicate = False
    for em in existing_matches:
        if is_duplicate(nm, em):
            duplicate = True
            # Update channels if missing
            for ch in nm["channels"]:
                if ch not in em["channels"]:
                    em["channels"].append(ch)
            break
            
    if not duplicate:
        # Create match object
        match_obj = {
            "id": uuid.uuid4().int & ((1 << 31) - 1),
            "home_team": nm["home_team"],
            "away_team": nm["away_team"],
            "kickoff_time": nm["kickoff_time"],
            "channels": nm["channels"],
            "competition": nm["competition"],
            "status": "scheduled",
            "sport": "Futebol",
            "gender": "Masculino",
            "stream_url": None,
            "stadium": None
        }
        existing_matches.append(match_obj)
        added_count += 1

print(f"Added {added_count} new matches.")

# Re-group matches by date
# Parse and sort
existing_matches.sort(key=lambda x: x["kickoff_time"])

def get_lisbon_date_key(iso_str):
    # E.g. "2026-07-25T19:00:00+01:00" -> "2026-07-25"
    return iso_str[:10]

groups_dict = {}
for m in existing_matches:
    date_key = get_lisbon_date_key(m["kickoff_time"])
    if date_key not in groups_dict:
        groups_dict[date_key] = []
    groups_dict[date_key].append(m)

# Build groups structure
groups = []
for date_key in sorted(groups_dict.keys()):
    groups.append({
        "date": date_key,
        "matches": groups_dict[date_key]
    })

# Write back
data["groups"] = groups
data["total"] = len(existing_matches)
data["last_update"] = datetime.now(timezone.utc).isoformat()

with open(matches_path, "w", encoding="utf-8") as f:
    json.dump(data, f, ensure_ascii=False, indent=2)

print("matches.json written successfully.")
