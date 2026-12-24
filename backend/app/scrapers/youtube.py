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
import json
import asyncio
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
from html import unescape

import httpx

from app.config import settings
from app.scrapers.base import BaseScraper, RawEvent

logger = logging.getLogger(__name__)

YOUTUBE_SEARCH_URL = "https://www.googleapis.com/youtube/v3/search"
YOUTUBE_VIDEOS_URL = "https://www.googleapis.com/youtube/v3/videos"


def player_metadata(html):
    marker = re.search(r'(?:var\s+)?ytInitialPlayerResponse\s*=\s*', html)
    if not marker:
        return {}
    try:
        return json.JSONDecoder().raw_decode(html[marker.end():])[0]
    except (ValueError, TypeError):
        return {}


def tidy_title(title):
    """Put the "A x B" part first: channels wrap it in slogans, flags and emoji, as in
    "EM DIRETO 🔴 SLOGAN | A X B| Liga" or "A x B ⚽️ Taça de Portugal | Final"."""
    title = re.sub('[\U0001F1E6-\U0001F1FF]|\U0001F3F4[\U000E0020-\U000E007F]+', '', unescape(title or ''))  # Flags sit beside a team.
    parts = re.split('[|\u2600-\u27BF\u2B00-\u2BFF\U0001F300-\U0001FAFF\u200D\uFE0F]+', title)
    parts = [re.sub(r'^\W*(?:em direto|ao vivo|direto)\b[\s:|–—-]*', '', re.sub(r'\s+', ' ', p), flags=re.I).strip() for p in parts]
    parts = [p for p in parts if re.search(r'\w', p)]
    return ' | '.join(sorted(parts, key=lambda p: not re.search(r'\s(?:x|vs\.?)\s', p, re.I)))


class YouTubeScraper(BaseScraper):
    name = "youtube"

    def __init__(self, channel_id=None, channel_name='LivemodeTV'):
        self.channel_id = channel_id or settings.LIVEMODE_CHANNEL_ID or 'UCrYhacSar0c5Oq_Qdl3SH-g'
        self.channel_name = channel_name

    async def fetch_schedule(self, target_date: datetime | None = None) -> list[RawEvent]:
        """Fetch confirmed broadcasts; fixture kickoff is verified separately."""

        if not settings.youtube_enabled:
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
        """Discover broadcasts using RSS and the Streams tab, including upcoming videos."""
        videos = {}
        async with httpx.AsyncClient(timeout=20, follow_redirects=True,
                cookies={'SOCS': 'CAI', 'CONSENT': 'YES+'}) as client:
            try:
                response = await client.get(f"https://www.youtube.com/feeds/videos.xml?channel_id={self.channel_id}")
                response.raise_for_status()
                ns = {'a': 'http://www.w3.org/2005/Atom', 'yt': 'http://www.youtube.com/xml/schemas/2015'}
                for entry in ET.fromstring(response.text).findall('a:entry', ns):
                    video = entry.findtext('yt:videoId', namespaces=ns)
                    if video:
                        videos[video] = entry.findtext('a:title', default='', namespaces=ns)
            except (httpx.HTTPError, ET.ParseError) as exc:
                logger.warning('%s RSS unavailable: %s', self.channel_name, exc)
            try:
                response = await client.get(f'https://www.youtube.com/channel/{self.channel_id}/streams')
                response.raise_for_status()
                for video in re.findall(r'"videoId":"([A-Za-z0-9_-]{11})"', response.text):
                    videos.setdefault(video, '')
            except httpx.HTTPError as exc:
                logger.warning('%s Streams tab unavailable: %s', self.channel_name, exc)
            semaphore = asyncio.Semaphore(4)
            async def read_video(video, title):
                async with semaphore:
                    try:
                        url = f'https://www.youtube.com/watch?v={video}'
                        watch = await client.get(url)
                        watch.raise_for_status()
                        player = player_metadata(watch.text)
                        details = player.get('videoDetails', {})
                        if details.get('channelId') != self.channel_id:
                            return None
                        start = re.search(r'"startTimestamp"\s*:\s*"([^"]+)"', watch.text)
                        if not start or '"endTimestamp"' in watch.text:
                            return None
                        return self._make_event(details.get('title', title), start[1], url)
                    except (httpx.HTTPError, ValueError):
                        return None
            results = await asyncio.gather(*(read_video(v, t) for v, t in list(videos.items())[:60]))
            return [event for event in results if event]

    def _make_event(self, title, start_iso, url):
        from app.normalizer import parse_teams_from_title
        title = tidy_title(title)
        if not start_iso or not parse_teams_from_title(title):
            return None
        if re.search(r'highlights|resumo|jogo completo|repeti', title, re.I):
            return None
        return RawEvent(title=title,
            start_time=datetime.fromisoformat(start_iso.replace('Z', '+00:00')),
            channel=self.channel_name, competition=self._extract_competition(title),
            extra={"url": url, "source": self.name, "is_live": True, "time_kind": "broadcast_start"})

    async def _search_upcoming(self, client: httpx.AsyncClient) -> list[RawEvent]:
        """Search for upcoming live streams on the channel."""
        try:
            params = {
                "key": settings.YOUTUBE_API_KEY,
                "channelId": self.channel_id,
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
                "channelId": self.channel_id,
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

                if not title or not re.search(r"x|vs|em direto|direto|jogo completo|mundial", title, re.IGNORECASE):
                    continue

                # Get scheduled start time from video details
                details = video_details.get(video_id, {})
                live_details = details.get("liveStreamingDetails", {})
                if live_details.get("actualEndTime"):
                    continue
                start_str = live_details.get("scheduledStartTime") or live_details.get("actualStartTime")
                event = self._make_event(title, start_str, f"https://www.youtube.com/watch?v={video_id}")
                if event:
                    events.append(event)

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


class RTPYouTubeScraper(YouTubeScraper):
    """Official @RTPDesporto channel linked from RTP's own announcement."""
    name = 'rtp_youtube'

    def __init__(self):
        super().__init__('UCBNIdz-HDsv_qB_oW1B0Zyw', 'RTP Desporto')
