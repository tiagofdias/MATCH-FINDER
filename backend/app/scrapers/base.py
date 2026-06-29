"""
ONDEBOLA — Abstract base scraper.

All scrapers inherit from this class and implement fetch_schedule().
"""

from abc import ABC, abstractmethod
from dataclasses import dataclass, field
from datetime import datetime


@dataclass
class RawEvent:
    """A raw program event as scraped from a source."""
    title: str
    start_time: datetime
    channel: str
    competition: str | None = None
    end_time: datetime | None = None
    extra: dict = field(default_factory=dict)


class BaseScraper(ABC):
    """
    Abstract scraper interface.
    Each scraper targets a specific data source and returns raw events.
    """

    name: str = "base"

    @abstractmethod
    async def fetch_schedule(self, target_date: datetime | None = None) -> list[RawEvent]:
        """
        Fetch raw program events for a given date.
        If target_date is None, fetch today's schedule.

        Returns a list of RawEvent dataclasses.
        """
        ...

    def __repr__(self) -> str:
        return f"<{self.__class__.__name__} scraper>"
