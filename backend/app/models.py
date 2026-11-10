"""
ONDEBOLA — In-memory models and data store.
No database or SQLAlchemy dependencies.
"""

import uuid
import threading
from datetime import datetime, timezone

# Global in-memory cache of matches. Key is the unique match_hash.
MATCHES: dict[str, "Match"] = {}
CACHE_LOCK = threading.RLock()
LAST_UPDATE: datetime | None = None


def snapshot_matches():
    with CACHE_LOCK:
        return list(MATCHES.values())


class Match:
    def __init__(
        self,
        home_team: str,
        away_team: str,
        kickoff_time: datetime,
        channels: list[str],
        competition: str | None = None,
        status: str = "scheduled",
        source: str | None = None,
        match_hash: str = "",
        sport: str = "Futebol",
        gender: str = "Masculino",
        stream_url: str | None = None,
        stadium: str | None = None,
        feed_type: str | None = None,
        broadcast_urls: dict[str, str] | None = None,
        kickoff_verified: bool = False,
        kickoff_source_url: str | None = None,
        broadcast_start_times: dict[str, str] | None = None,
        classification_verified: bool = False,
        squad: str | None = None,
    ):
        from app.normalizer import normalize_channel_name
        from app.kickoff import fixture_id_from_url
        # A fixture page ID is stable across runs, so stars and notifications stay attached.
        fixture_id = fixture_id_from_url(kickoff_source_url)
        self.id = int(fixture_id) & ((1 << 31) - 1) if fixture_id else uuid.uuid4().int & ((1 << 31) - 1)
        self.squad = squad
        self.home_team = home_team
        self.away_team = away_team
        self.kickoff_time = kickoff_time
        self.kickoff_verified = kickoff_verified
        self.kickoff_source_url = kickoff_source_url
        self.classification_verified = classification_verified
        self.broadcast_start_times = dict(broadcast_start_times or {})
        self.channels = list(dict.fromkeys(normalize_channel_name(ch) for ch in channels))  # preserve order, unique
        self._clean_channels()
        self.competition = competition
        self.status = status
        self.source = source
        self.match_hash = match_hash
        self.sport = sport
        self.gender = gender
        self.stream_url = stream_url
        self.broadcast_urls = dict(broadcast_urls or {})
        self.broadcast_evidence = []
        if stream_url and len(self.channels) == 1:
            self.broadcast_urls[self.channels[0]] = stream_url
        self.stadium = stadium
        self.feed_type = feed_type
        self.created_at = datetime.utcnow()
        self.updated_at = datetime.utcnow()

    def _clean_channels(self):
        """Deduplicate and clean channels list to resolve conflicts/exclusivities."""
        if not self.channels:
            return

        self.channels = list(dict.fromkeys(ch for ch in self.channels if ch))

    def get_channels(self) -> list[str]:
        """Retrieve channels list."""
        return self.channels

    def set_channels(self, channel_list: list[str]):
        """Store unique channels list."""
        from app.normalizer import normalize_channel_name
        self.channels = list(dict.fromkeys(normalize_channel_name(ch) for ch in channel_list))
        self._clean_channels()
        self.updated_at = datetime.utcnow()

    def add_channel(self, channel: str):
        """Append channel if not present."""
        from app.normalizer import normalize_channel_name
        norm_ch = normalize_channel_name(channel)
        if norm_ch not in self.channels:
            self.channels.append(norm_ch)
            self._clean_channels()
            self.updated_at = datetime.utcnow()

    def to_dict(self) -> dict:
        return {
            "id": self.id,
            "home_team": self.home_team,
            "away_team": self.away_team,
            "kickoff_time": (self.kickoff_time.replace(tzinfo=timezone.utc).isoformat() if self.kickoff_time.tzinfo is None else self.kickoff_time.isoformat()) if self.kickoff_time else None,
            "kickoff_verified": self.kickoff_verified,
            "kickoff_source_url": self.kickoff_source_url,
            "classification_verified": self.classification_verified,
            "channels": self.channels,
            "competition": self.competition,
            "status": self.status,
            "source": self.source,
            "sport": self.sport,
            "gender": self.gender,
            "squad": self.squad,
            "stream_url": self.stream_url,
            "broadcast_urls": self.broadcast_urls,
            "broadcast_start_times": self.broadcast_start_times,
            "broadcast_evidence": self.broadcast_evidence,
            "stadium": self.stadium,
        }
