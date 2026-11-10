"""
ONDEBOLA — Pydantic schemas for API responses.
"""

from datetime import datetime
from pydantic import BaseModel


class MatchResponse(BaseModel):
    id: int
    home_team: str
    away_team: str
    kickoff_time: datetime
    kickoff_verified: bool = False
    classification_verified: bool = False
    kickoff_source_url: str | None = None
    channels: list[str]
    competition: str | None
    status: str
    sport: str
    gender: str
    stream_url: str | None = None
    broadcast_urls: dict[str, str] = {}
    broadcast_start_times: dict[str, str] = {}
    broadcast_evidence: list[dict] = []
    source: str | None = None
    stadium: str | None = None

    class Config:
        from_attributes = True


class DateGroupResponse(BaseModel):
    """Matches grouped under a single date."""
    date: str  # ISO date string "2026-06-28"
    matches: list[MatchResponse]


class ScheduleResponse(BaseModel):
    """Top-level API response: list of date groups."""
    total: int
    last_update: str | None = None
    groups: list[DateGroupResponse]
    competition_translations: dict[str, str] = {}


class HealthResponse(BaseModel):
    status: str
    matches_count: int
    last_scrape: str | None
