"""
ONDEBOLA — Application settings.
Loads from environment variables / .env file.
"""

import os
from pathlib import Path
from dotenv import load_dotenv

# Load .env from backend root
_env_path = Path(__file__).resolve().parent.parent / ".env"
load_dotenv(_env_path)


class Settings:
    # YouTube
    YOUTUBE_API_KEY: str = os.getenv("YOUTUBE_API_KEY", "")
    LIVEMODE_CHANNEL_ID: str = os.getenv("LIVEMODE_CHANNEL_ID", "")
    YOUTUBE_REGION_CODE: str = os.getenv("YOUTUBE_REGION_CODE", "PT")

    # Gemini
    GEMINI_API_KEY: str = os.getenv("GEMINI_API_KEY", "")

    # Scheduler hours (24h format)
    SCRAPE_HOUR_1: int = int(os.getenv("SCRAPE_HOUR_1", "6"))
    SCRAPE_HOUR_2: int = int(os.getenv("SCRAPE_HOUR_2", "12"))

    # CORS
    FRONTEND_URL: str = os.getenv("FRONTEND_URL", "http://localhost:5173")

    @property
    def youtube_enabled(self) -> bool:
        return bool(self.YOUTUBE_API_KEY)

    @property
    def gemini_enabled(self) -> bool:
        return bool(self.GEMINI_API_KEY)


settings = Settings()
