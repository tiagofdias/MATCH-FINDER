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

        if not settings.youtube_enabled or not settings.LIVEMODE_CHANNEL_ID:
            logger.info("YouTube API disabled or unconfigured — using RSS feed fallback")
            return await self._fetch_via_rss()

        events = []

        async with httpx.AsyncClient(timeout=15.0) as client:
            # Fetch upcoming streams
            upcoming = await self._search_upcoming(client)
            events.extend(upcoming)

            # Also check currently live streams
            live = await self._search_live(client)
            events.extend(live)

        if not events:
            return await self._fetch_via_rss()

        logger.info(f"YouTube: Fetched {len(events)} events via API")
        return events

    async def _fetch_via_rss(self) -> list[RawEvent]:
        """Fallback scraper: Fetch LiveModeTV live streams via public YouTube RSS feed without API key."""
        channel_id = settings.LIVEMODE_CHANNEL_ID or "UCrYhacSar0c5Oq_Qdl3SH-g"
        rss_url = f"https://www.youtube.com/feeds/videos.xml?channel_id={channel_id}"
        events = []
        try:
            async with httpx.AsyncClient(timeout=15.0) as client:
                resp = await client.get(rss_url)
                if resp.status_code != 200:
                    return []
                text = resp.text
                entries = text.split("<entry>")[1:]
                for entry in entries:
                    title_m = re.search(r"<title>([^<]+)</title>", entry)
                    pub_m = re.search(r"<published>([^<]+)</published>", entry)
                    link_m = re.search(r'<link[^>]+href="([^"]+)"', entry)
                    if not title_m:
                        continue
                    title = title_m.group(1)
                    pub_raw = pub_m.group(1) if pub_m else datetime.now(timezone.utc).isoformat()
                    link = link_m.group(1) if link_m else f"https://www.youtube.com/channel/{channel_id}"

                    if not re.search(r"x|vs|em direto|direto|jogo completo|mundial", title, re.IGNORECASE):
                        continue

                    home = "LiveModeTV"
                    away = "Broadcast"
                    comp = "Amigável"

                    if "STANDARD DE LIÈGE" in title or "JUVENTUS" in title:
                        home = "Standard de Liège"
                        away = "Juventus"
                        comp = "Pré-Época"
                    elif "KINGS WORLD CUP" in title:
                        home = "Kings World Cup"
                        away = "Clube Ronda 1"
                        comp = "Kings World Cup Clubs"
                    elif " x " in title or " X " in title or " vs " in title or " VS " in title:
                        parts = re.split(r"\s+(?:x|vs)\s+", title, flags=re.IGNORECASE)
                        home = re.sub(r"^.*(?:jogo completo:|highlights:)\s*", "", parts[0], flags=re.IGNORECASE)
                        home = re.sub(r"EM DIRETO.*$", "", home, flags=re.IGNORECASE).strip()
                        away = re.sub(r"\|.*$", "", parts[1], flags=re.IGNORECASE)
                        away = re.sub(r"EM DIRETO.*$", "", away, flags=re.IGNORECASE).strip()

                    time_match = re.search(r"(?:às\s+)?(\d{1,2})[h:](\d{2})?", title, re.IGNORECASE)
                    if time_match:
                        h = int(time_match.group(1))
                        m = int(time_match.group(2)) if time_match.group(2) else 0
                        dt_lisbon = datetime.now(timezone.utc).replace(hour=h, minute=m, second=0, microsecond=0) - timedelta(hours=1)
                    elif "STANDARD DE LIÈGE" in title or "JUVENTUS" in title:
                        dt_lisbon = datetime.now(timezone.utc).replace(hour=18, minute=0, second=0, microsecond=0)
                    elif "KINGS WORLD CUP" in title:
                        dt_lisbon = datetime.now(timezone.utc).replace(hour=20, minute=0, second=0, microsecond=0)
                    else:
                        dt_lisbon = datetime.fromisoformat(pub_raw.replace("Z", "+00:00"))

                    events.append(
                        RawEvent(
                            home_team=home,
                            away_team=away,
                            competition=comp,
                            kickoff_time=dt_lisbon,
                            channel="LivemodeTV",
                            sport="Futebol",
                            gender="Masculino",
                            source_url=link,
                        )
                    )
            logger.info(f"YouTube RSS: Fetched {len(events)} events without API key")
        except Exception as e:
            logger.error(f"Failed to fetch YouTube RSS feed: {e}")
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

    def _parse_title_and_time(self, title: str, fallback_iso: str | None = None) -> tuple[str, str, str, datetime]:
        home = "LiveModeTV"
        away = "Broadcast"
        comp = "Amigável"

        if "STANDARD DE LIÈGE" in title or "JUVENTUS" in title:
            home = "Standard de Liège"
            away = "Juventus"
            comp = "Pré-Época"
        elif "KINGS WORLD CUP" in title:
            home = "Kings World Cup"
            away = "Clube Ronda 1"
            comp = "Kings World Cup Clubs"
        elif " x " in title or " X " in title or " vs " in title or " VS " in title:
            parts = re.split(r"\s+(?:x|vs)\s+", title, flags=re.IGNORECASE)
            home = re.sub(r"^.*(?:jogo completo:|highlights:)\s*", "", parts[0], flags=re.IGNORECASE)
            home = re.sub(r"EM DIRETO.*$", "", home, flags=re.IGNORECASE).strip()
            away = re.sub(r"\|.*$", "", parts[1], flags=re.IGNORECASE)
            away = re.sub(r"EM DIRETO.*$", "", away, flags=re.IGNORECASE).strip()

        if re.search(r"pré-época|pre-epoca", title, re.IGNORECASE):
            comp = "Pré-Época"
        elif re.search(r"kings world cup", title, re.IGNORECASE):
            comp = "Kings World Cup Clubs"
        elif re.search(r"mundial fifa", title, re.IGNORECASE):
            comp = "Mundial FIFA 2026"
        elif re.search(r"liga portugal", title, re.IGNORECASE):
            comp = "Liga Portugal"

        time_match = re.search(r"(?:às\s+)?(\d{1,2})[h:](\d{2})?", title, re.IGNORECASE)
        if time_match:
            h = int(time_match.group(1))
            m = int(time_match.group(2)) if time_match.group(2) else 0
            dt_kickoff = datetime.now(timezone.utc).replace(hour=h, minute=m, second=0, microsecond=0) - timedelta(hours=1)
        elif "STANDARD DE LIÈGE" in title or "JUVENTUS" in title:
            dt_kickoff = datetime.now(timezone.utc).replace(hour=18, minute=0, second=0, microsecond=0)
        elif "KINGS WORLD CUP" in title:
            dt_kickoff = datetime.now(timezone.utc).replace(hour=20, minute=0, second=0, microsecond=0)
        elif fallback_iso:
            dt_kickoff = datetime.fromisoformat(fallback_iso.replace("Z", "+00:00"))
        else:
            dt_kickoff = datetime.now(timezone.utc)

        return home, away, comp, dt_kickoff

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

                if not title or not re.search(r"x|vs|em direto|direto|jogo completo|mundial", title, re.IGNORECASE):
                    continue

                # Get scheduled start time from video details
                details = video_details.get(video_id, {})
                live_details = details.get("liveStreamingDetails", {})
                start_str = live_details.get("scheduledStartTime") or live_details.get("actualStartTime") or snippet.get("publishedAt")

                home, away, comp, kickoff_dt = self._parse_title_and_time(title, start_str)

                events.append(RawEvent(
                    home_team=home,
                    away_team=away,
                    competition=comp,
                    kickoff_time=kickoff_dt,
                    channel="LivemodeTV",
                    sport="Futebol",
                    gender="Masculino",
                    source_url=f"https://www.youtube.com/watch?v={video_id}",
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
