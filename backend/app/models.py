"""
ONDEBOLA — In-memory models and data store.
No database or SQLAlchemy dependencies.
"""

import uuid
from datetime import datetime, timezone

# Global in-memory cache of matches. Key is the unique match_hash.
MATCHES: dict[str, "Match"] = {}
LAST_UPDATE: datetime | None = None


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
    ):
        from app.normalizer import normalize_channel_name
        self.id = uuid.uuid4().int & ((1 << 31) - 1)  # 32-bit positive integer
        self.home_team = home_team
        self.away_team = away_team
        self.kickoff_time = kickoff_time
        self.channels = list(dict.fromkeys(normalize_channel_name(ch) for ch in channels))  # preserve order, unique
        self._clean_channels()
        self.competition = competition
        self.status = status
        self.source = source
        self.match_hash = match_hash
        self.sport = sport
        self.gender = gender
        self.stream_url = stream_url
        self.stadium = stadium
        self.feed_type = feed_type
        self.created_at = datetime.utcnow()
        self.updated_at = datetime.utcnow()

    def _clean_channels(self):
        """Deduplicate and clean channels list to resolve conflicts/exclusivities."""
        if not self.channels:
            return

        cleaned = []
        has_fta = False
        pay_tv_network = None  # "SPORT TV", "DAZN", or "BTV"

        for ch in self.channels:
            ch_upper = ch.upper()

            # 1. Check if it's a generalist FTA channel (RTP, SIC, TVI)
            is_ch_fta = ch_upper in {"TVI", "SIC", "RTP 1", "RTP 2", "RTP 3", "RTP"}

            # 2. Identify premium pay-TV network
            ch_pay_tv = None
            if "SPORT TV" in ch_upper or "SPORTTV" in ch_upper:
                ch_pay_tv = "SPORT TV"
            elif "DAZN" in ch_upper or "ELEVEN" in ch_upper:
                ch_pay_tv = "DAZN"
            elif "BENFICA TV" in ch_upper or "BTV" in ch_upper:
                ch_pay_tv = "BTV"

            # 3. Apply conflict resolution: preserve first added (EPG) channels
            if is_ch_fta:
                if has_fta:
                    continue
                has_fta = True
            elif ch_pay_tv:
                if pay_tv_network and pay_tv_network != ch_pay_tv:
                    continue
                pay_tv_network = ch_pay_tv

            cleaned.append(ch)

        self.channels = cleaned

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
            "kickoff_time": self.kickoff_time.isoformat() if self.kickoff_time else None,
            "channels": self.channels,
            "competition": self.competition,
            "status": self.status,
            "source": self.source,
            "sport": self.sport,
            "gender": self.gender,
            "stream_url": self.stream_url,
            "stadium": self.stadium,
        }
