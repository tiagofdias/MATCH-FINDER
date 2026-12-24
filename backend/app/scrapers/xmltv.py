"""
ONDEBOLA — XMLTV EPG Scraper.

Targets the consolidated public Portuguese EPG feed from m3upt.com,
which is updated daily and contains guides for:
- Benfica TV
- DAZN 1 to 5 (formerly Eleven)
- RTP 1, 2, 3
- SIC, TVI
- V+ TVI
- Canal 11
- Sport TV 1-7, Sport TV+
"""

import gzip
import logging
import lzma
import re
import xml.etree.ElementTree as ET
from datetime import datetime, timezone

import httpx

from app.retry import get_with_retry
from app.scrapers.base import BaseScraper, RawEvent

logger = logging.getLogger(__name__)

EPG_FEEDS = [
    {"url": "https://raw.githubusercontent.com/LITUATUI/M3UPT/main/EPG/epg-meo-pt.xml.xz", "format": "xz", "feed_type": "operator"},
    {"url": "https://raw.githubusercontent.com/LITUATUI/M3UPT/main/EPG/epg-sic-pt.xml.xz", "format": "xz", "feed_type": "official"},
    {"url": "https://raw.githubusercontent.com/LITUATUI/M3UPT/main/EPG/epg-tvi-pt.xml.xz", "format": "xz", "feed_type": "official"},
    {"url": "https://raw.githubusercontent.com/LITUATUI/M3UPT/main/EPG/epg-rtp-pt.xml.xz", "format": "xz", "feed_type": "official"},
]

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
}

# Map EPG channel IDs to ONDEBOLA standard channel names
CHANNEL_MAPPING = {
    "BenficaTV.pt": "Benfica TV",
    "DAZN1.pt": "DAZN 1",
    "DAZN2.pt": "DAZN 2",
    "DAZN3.pt": "DAZN 3",
    "DAZN4.pt": "DAZN 4",
    "DAZN5.pt": "DAZN 5",
    # The MEO feed names the Portuguese DAZN channels "DAZN1.uk@Portugal".
    "DAZN1.uk": "DAZN 1",
    "DAZN2.uk": "DAZN 2",
    "DAZN3.uk": "DAZN 3",
    "DAZN4.uk": "DAZN 4",
    "DAZN5.uk": "DAZN 5",
    "RTPDesporto.pt": "RTP Desporto",
    "RTPDesporto1.pt": "RTP Desporto 1",
    "RTPDesporto2.pt": "RTP Desporto 2",
    "RTPDesporto3.pt": "RTP Desporto 3",
    "RTPDesporto4.pt": "RTP Desporto 4",
    "RTPDesporto5.pt": "RTP Desporto 5",
    "RTPDesporto6.pt": "RTP Desporto 6",
    "RTP1.pt": "RTP1",
    "RTP2.pt": "RTP2",
    "RTP3.pt": "RTP3",
    "SIC.pt": "SIC",
    "TVI.pt": "TVI",
    "VPlusTVI.pt": "V+ TVI",
    "Canal11.pt": "Canal 11",
    "SportTV1.pt": "SPORT TV1",
    "SportTV2.pt": "SPORT TV2",
    "SportTV3.pt": "SPORT TV3",
    "SportTV4.pt": "SPORT TV4",
    "SportTV5.pt": "SPORT TV5",
    "SportTV6.pt": "SPORT TV6",
    "SportTV7.pt": "SPORT TV7",
    "SportTVPlus.pt": "SPORT TV+",
    "SportingTV.pt": "Sporting TV"
}


class XMLTVScraper(BaseScraper):
    name = "xmltv"

    def __init__(self, feeds=None):
        self.feeds = feeds or EPG_FEEDS

    async def fetch_schedule(self, target_date: datetime | None = None) -> list[RawEvent]:
        """Fetch and parse the Portuguese XMLTV EPG feeds."""
        events = []

        try:
            async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
                for feed in self.feeds:
                    url = feed["url"]
                    fmt = feed["format"]
                    logger.info(f"XMLTV: Fetching EPG feed from {url}")

                    try:
                        response = await get_with_retry(client, url, headers=HEADERS)
                        if response.status_code != 200:
                            logger.error(f"XMLTV: Failed to fetch EPG from {url}: {response.status_code}")
                            continue

                        # Decompress payload
                        if fmt == "gzip":
                            xml_data = gzip.decompress(response.content).decode("utf-8", errors="ignore")
                        elif fmt == "xz":
                            xml_data = lzma.decompress(response.content).decode("utf-8", errors="ignore")
                        else:
                            xml_data = response.text

                        logger.info(f"XMLTV: Decompressed feed size: {len(xml_data) / (1024 * 1024):.2f} MB")

                        # Parse XML using ElementTree
                        root = ET.fromstring(xml_data)
                        logger.debug("XMLTV: Successfully parsed XML tree structure")

                        # Parse programme items
                        for prog in root.findall("programme"):
                            channel_id = prog.get("channel")
                            if not channel_id:
                                continue

                            # Normalize channel ID (strip suffix like @SD, @HD)
                            normalized_channel_id = channel_id.split("@")[0]

                            if normalized_channel_id not in CHANNEL_MAPPING:
                                continue

                            # Extract title
                            title_el = prog.find("title")
                            title = title_el.text if title_el is not None else ""
                            if not title:
                                continue

                            # Extract sub-title and description
                            sub_el = prog.find("sub-title")
                            sub = sub_el.text if sub_el is not None else ""
                            desc_el = prog.find("desc")
                            desc = desc_el.text if desc_el is not None else ""

                            # Extract start and stop times
                            start_str = prog.get("start")
                            stop_str = prog.get("stop")
                            if not start_str:
                                continue

                            try:
                                dt_aware = datetime.strptime(start_str, "%Y%m%d%H%M%S %z")
                                start_time = dt_aware.astimezone(timezone.utc).replace(tzinfo=None)
                            except Exception as e:
                                logger.debug(f"XMLTV: Failed to parse start time '{start_str}': {e}")
                                continue

                            # Parse end time for duration-based replay detection
                            end_time = None
                            duration_minutes = 0
                            if stop_str:
                                try:
                                    stop_aware = datetime.strptime(stop_str, "%Y%m%d%H%M%S %z")
                                    end_time = stop_aware.astimezone(timezone.utc).replace(tzinfo=None)
                                    duration_minutes = (end_time - start_time).total_seconds() / 60
                                except Exception:
                                    pass

                            # Preprocess title to expose parenthesized matchups as standard segments for competition extraction
                            processed_title = title
                            parenthesized_match = re.search(
                                r"\(([^)]+?\s+(?:x|vs\.?|versus)\s+[^)]+?)\)", title, re.IGNORECASE
                            )
                            if parenthesized_match:
                                matchup = parenthesized_match.group(1)
                                # Replace the entire parenthesized block with " - Matchup - "
                                processed_title = title.replace(parenthesized_match.group(0), f" - {matchup} - ")
                                # Collapse multiple spaces and dashes
                                processed_title = re.sub(r"\s*-\s*-\s*", " - ", processed_title)
                                processed_title = re.sub(r"\s+", " ", processed_title).strip()

                            # Extract competition from preprocessed title structure
                            competition = self._extract_competition_from_title(processed_title, sub, desc)

                            channel = CHANNEL_MAPPING[normalized_channel_id]

                            events.append(
                                RawEvent(
                                    title=title,
                                    start_time=start_time,
                                    end_time=end_time,
                                    channel=channel,
                                    competition=competition,
                                    extra={
                                        "sub_title": sub,
                                        "description": desc,
                                        "duration_minutes": duration_minutes,
                                        "channel": channel,
                                        "source": "xmltv",
                                        "start_time": start_time,
                                        "feed_type": feed.get("feed_type"),
                                        "source_url": url,
                                    },
                                )
                            )

                    except Exception as fe:
                        logger.error(f"XMLTV: Error parsing feed {url}: {fe}")

            logger.info(f"XMLTV: Parsed {len(events)} events for target channels")
            return events

        except Exception as e:
            logger.error(f"XMLTV: Error fetching or parsing XMLTV guide: {e}")
            return []

    @staticmethod
    def _extract_competition_from_title(title: str, sub: str, desc: str) -> str | None:
        """
        Extract competition name from the EPG title.
        
        Title patterns from Portuguese EPG:
          "Mundial 2026 - Brasil x Japão - 16-Avos Final (Direto)"
          "La Liga EA Sports 2025-26 - At. Madrid x Barcelona - Md30"
          "UEFA Champions League 2025-26 - Chelsea x Benfica"
          "Torneio Maurice Revello 2026 - Portugal x Tunísia - Final"
          "Liga Europeia de Voleibol Masculino 2026 - ..."
          "Eredivisie 2025-26 - Sparta Rotterdam x PSV - Md30"
        
        Also handles the case where the matchup is in the description/sub-title
        rather than the title itself:
          Title: "Troféu do Algarve 2026"
          Desc:  "SL Benfica vs CR Flamengo"
        In this case the entire title (cleaned) is the competition name.
        
        The competition is typically the first segment before the matchup.
        """
        import re
        
        if not title:
            return sub or desc or None

        # Split by dash/hyphen segments
        segments = re.split(r"\s*[-–—]\s*", title)
        
        # Find which segment contains the matchup (" x " or " vs ")
        matchup_idx = -1
        for i, seg in enumerate(segments):
            if re.search(r"\s+(?:x|vs\.?)\s+", seg, re.IGNORECASE):
                matchup_idx = i
                break
        
        if matchup_idx > 0:
            # Everything before the matchup segment is the competition
            comp_parts = segments[:matchup_idx]
            competition = " - ".join(comp_parts).strip()
            # Clean up common suffixes like "(Direto)"
            competition = re.sub(r"\s*\((?:Direto|Rep|Repetição|Repeticao)\)\s*", "", competition, flags=re.IGNORECASE).strip()
            if competition:
                return competition
                
        # If no matchup was found, check if any segment is a known stage name (like Meia-Final, Final, etc.),
        # which indicates everything before that segment is the competition name.
        stage_kws = ["meia-final", "meias-finais", "final", "finais", "quartos", "oitavos", "16-avos", "grupo", "fase", "eliminatória", "eliminatoria"]
        stage_idx = -1
        for i, seg in enumerate(segments[1:], start=1):
            seg_lower = seg.lower()
            if any(kw in seg_lower for kw in stage_kws):
                stage_idx = i
                break
                
        if stage_idx > 0:
            comp_parts = segments[:stage_idx]
            competition = " - ".join(comp_parts).strip()
            competition = re.sub(r"\s*\((?:Direto|Rep|Repetição|Repeticao)\)\s*", "", competition, flags=re.IGNORECASE).strip()
            if competition:
                return competition
        
        # Fallback: try known competition patterns in the title
        comp_patterns = [
            r"(Mundial(?:\s+FIFA)?\s*\d{4})",
            r"(UEFA\s+(?:Champions|Europa|Conference)\s+League\s*\d{4}-?\d{2,4}?)",
            r"(Liga\s+(?:Portugal|NOS|Bwin)\s*\d{4}-?\d{2,4}?)",
            r"(La\s+Liga\s+\w+\s*\d{4}-?\d{2,4}?)",
            r"(Premier\s+League\s*\d{4}-?\d{2,4}?)",
            r"(Bundesliga\s*\d{4}-?\d{2,4}?)",
            r"(Ligue\s+1\s*\d{4}-?\d{2,4}?)",
            r"(Serie\s+A\s*\d{4}-?\d{2,4}?)",
            r"(Eredivisie\s*\d{4}-?\d{2,4}?)",
            r"(Taça\s+de\s+Portugal)",
            r"(Torneio\s+[\w\s]+\d{4})",
            r"(Troféu\s+[\w\s]+\d{4})",
            r"(Trofeu\s+[\w\s]+\d{4})",
            r"(Liga\s+Francesa\s*\d{4}-?\d{2,4}?)",
        ]
        
        for pattern in comp_patterns:
            match = re.search(pattern, title, re.IGNORECASE)
            if match:
                return match.group(1).strip()

        # If the title has no matchup but the description or sub-title does,
        # then the title itself is likely the competition/tournament name.
        # e.g. Title: "Troféu do Algarve 2026", Desc: "SL Benfica vs CR Flamengo"
        matchup_re = r"\s+(?:x|vs\.?|versus)\s+"
        title_has_matchup = bool(re.search(matchup_re, title, re.IGNORECASE))
        desc_has_matchup = bool(re.search(matchup_re, desc, re.IGNORECASE)) if desc else False
        sub_has_matchup = bool(re.search(matchup_re, sub, re.IGNORECASE)) if sub else False

        if not title_has_matchup and (desc_has_matchup or sub_has_matchup):
            # Clean the title of metadata suffixes like "(Direto)" and use it as the competition
            cleaned_title = re.sub(r"\s*\((?:Direto|Rep|Repetição|Repeticao)\)\s*", "", title, flags=re.IGNORECASE).strip()
            if cleaned_title:
                return cleaned_title

        return sub or desc or None
