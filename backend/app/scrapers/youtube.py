"""
ONDEBOLA — YouTube Data API v3 Scraper for LivemodeTV.

Uses search.list with eventType=upcoming to find scheduled live streams
on the LivemodeTV YouTube channel.

Rate-aware: each search.list call costs 100 quota units.
Free tier: 10,000 units/day = max 100 search calls/day.

Gracefully disabled if no API key is configured.
"""

import logging
import re
from datetime import datetime

import httpx

from app.config import settings
from app.scrapers.base import BaseScraper, RawEvent

logger = logging.getLogger(__name__)

YOUTUBE_SEARCH_URL = "https://www.googleapis.com/youtube/v3/search"
YOUTUBE_VIDEOS_URL = "https://www.googleapis.com/youtube/v3/videos"


class YouTubeScraper(BaseScraper):
    name = "youtube"

    async def fetch_schedule(self, target_date: datetime | None = None) -> list[RawEvent]:
        """Fetch upcoming live streams from LivemodeTV."""

        if not settings.youtube_enabled:
            logger.info("YouTube scraper disabled: no API key configured")
            return []

        if not settings.LIVEMODE_CHANNEL_ID:
            logger.warning("YouTube scraper: no channel ID configured")
            return []

        events = []

        async with httpx.AsyncClient(timeout=15.0) as client:
            # Fetch upcoming streams
            upcoming = await self._search_upcoming(client)
            events.extend(upcoming)

            # Also check currently live streams
            live = await self._search_live(client)
            events.extend(live)

        logger.info(f"YouTube: Fetched {len(events)} events")
        return events

    async def _search_upcoming(self, client: httpx.AsyncClient) -> list[RawEvent]:
        """Search for upcoming live streams on the channel."""
        try:
            params = {
                "key": settings.YOUTUBE_API_KEY,
                "channelId": settings.LIVEMODE_CHANNEL_ID,
                "part": "snippet",
                "type": "video",
                "eventType": "upcoming",
                "maxResults": 25,
                "order": "date",
            }
            if settings.YOUTUBE_REGION_CODE:
                params["regionCode"] = settings.YOUTUBE_REGION_CODE

            response = await client.get(
                YOUTUBE_SEARCH_URL,
                params=params,
            )

            if response.status_code != 200:
                logger.error(f"YouTube API error: {response.status_code} - {response.text}")
                return []

            data = response.json()
            return await self._parse_search_results(client, data)

        except httpx.HTTPError as e:
            logger.error(f"YouTube API request failed: {e}")
            return []

    async def _search_live(self, client: httpx.AsyncClient) -> list[RawEvent]:
        """Search for currently live streams."""
        try:
            params = {
                "key": settings.YOUTUBE_API_KEY,
                "channelId": settings.LIVEMODE_CHANNEL_ID,
                "part": "snippet",
                "type": "video",
                "eventType": "live",
                "maxResults": 10,
            }
            if settings.YOUTUBE_REGION_CODE:
                params["regionCode"] = settings.YOUTUBE_REGION_CODE

            response = await client.get(
                YOUTUBE_SEARCH_URL,
                params=params,
            )

            if response.status_code != 200:
                return []

            data = response.json()
            return await self._parse_search_results(client, data, is_live=True)

        except httpx.HTTPError as e:
            logger.debug(f"YouTube live search failed: {e}")
            return []

    async def _parse_search_results(
        self, client: httpx.AsyncClient, data: dict, is_live: bool = False
    ) -> list[RawEvent]:
        """Parse YouTube search API response into RawEvents."""
        events = []
        items = data.get("items", [])

        if not items:
            return []

        # Get video IDs for detailed info (costs only 1 unit for videos.list)
        video_ids = [
            item["id"]["videoId"]
            for item in items
            if item.get("id", {}).get("videoId")
        ]

        # Fetch scheduled start times via videos.list (1 unit vs 100 for search)
        video_details = {}
        if video_ids:
            video_details = await self._get_video_details(client, video_ids)

        for item in items:
            try:
                snippet = item.get("snippet", {})
                video_id = item.get("id", {}).get("videoId", "")
                title = snippet.get("title", "")

                if not title:
                    continue

                # Get scheduled start time from video details
                details = video_details.get(video_id, {})
                live_details = details.get("liveStreamingDetails", {})

                if is_live:
                    start_str = live_details.get("actualStartTime", "")
                else:
                    start_str = live_details.get("scheduledStartTime", "")

                if start_str:
                    start_time = datetime.fromisoformat(start_str.replace("Z", "+00:00"))
                else:
                    # Fallback: use publish date
                    pub_str = snippet.get("publishedAt", "")
                    start_time = datetime.fromisoformat(pub_str.replace("Z", "+00:00")) if pub_str else datetime.now()

                events.append(RawEvent(
                    title=title,
                    start_time=start_time,
                    channel="LivemodeTV",
                    competition=self._extract_competition(title),
                    extra={
                        "video_id": video_id,
                        "url": f"https://www.youtube.com/watch?v={video_id}",
                        "is_live": is_live,
                        "source": "youtube",
                    },
                ))

            except (ValueError, KeyError) as e:
                logger.debug(f"YouTube: Failed to parse item: {e}")

        return events

    async def _get_video_details(
        self, client: httpx.AsyncClient, video_ids: list[str]
    ) -> dict:
        """Fetch video details (scheduled start time, etc.) — costs 1 unit."""
        try:
            response = await client.get(
                YOUTUBE_VIDEOS_URL,
                params={
                    "key": settings.YOUTUBE_API_KEY,
                    "id": ",".join(video_ids[:50]),  # Max 50 per request
                    "part": "liveStreamingDetails,snippet",
                },
            )

            if response.status_code != 200:
                return {}

            data = response.json()
            return {
                item["id"]: item
                for item in data.get("items", [])
            }

        except httpx.HTTPError:
            return {}

    def _extract_competition(self, title: str) -> str | None:
        """Try to extract competition name from video title."""
        competition_patterns = [
            r"(?i)(mundial.*?\d{4}|world.*?cup.*?\d{4})",
            r"(?i)(liga\s+portugal\w*)",
            r"(?i)(champions\s+league)",
            r"(?i)(europa\s+league)",
            r"(?i)(premier\s+league)",
            r"(?i)(la\s+liga)",
            r"(?i)(serie\s+a)",
            r"(?i)(bundesliga)",
            r"(?i)(ligue\s+1)",
            r"(?i)(taça\s+de\s+portugal)",
        ]

        for pattern in competition_patterns:
            match = re.search(pattern, title)
            if match:
                return match.group(1).strip()

        return None
