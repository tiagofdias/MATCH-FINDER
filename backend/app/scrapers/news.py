import logging
import json
import urllib.request
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime, timezone, timedelta
import zoneinfo
import httpx

from app.config import settings
from app.scrapers.base import BaseScraper, RawEvent
from app.filtering import is_channel_allowed_for_competition
from app.models import MATCHES

logger = logging.getLogger(__name__)

# Lisbon timezone definition
LISBON_TZ = zoneinfo.ZoneInfo("Europe/Lisbon")

class NewsScraper(BaseScraper):
    """
    Scraper that fetches football news via Google News RSS Search feed
    and enriches transmission channels of EXISTING matches in a closed environment using Gemini.
    """
    
    name = "news"

    async def fetch_schedule(self, target_date: datetime | None = None) -> list[RawEvent]:
        if not settings.GEMINI_API_KEY:
            logger.warning("Gemini Scraper: GEMINI_API_KEY settings not configured. Skipping news enrichment.")
            return []

        # 1. Gather confirmed matches from the in-memory MATCHES global database
        now_utc = datetime.utcnow()
        # Look ahead 10 days, and look back 3 hours
        cutoff = now_utc + timedelta(days=10)
        
        # Filter matches and build their text context
        candidate_matches = []
        for m in MATCHES.values():
            if (m.kickoff_time >= now_utc - timedelta(hours=3)) and (m.kickoff_time <= cutoff):
                candidate_matches.append(m)
                
        if not candidate_matches:
            logger.info("Gemini Scraper: No active/upcoming matches in the roster to enrich. Skipping news scrape.")
            return []
            
        logger.info(f"Gemini Scraper: Found {len(candidate_matches)} candidate matches to match against.")

        # Build the confirmed matches text block
        # Format: [ID] Home Team vs Away Team | Kickoff (Lisbon time) | Competition
        confirmed_matches_block = ""
        for m in candidate_matches:
            # Convert kickoff time to Lisbon local time for prompt context
            kickoff_local = m.kickoff_time.replace(tzinfo=timezone.utc).astimezone(LISBON_TZ)
            local_str = kickoff_local.strftime("%Y-%m-%d %H:%M")
            confirmed_matches_block += f"- Match ID: {m.id} | Matchup: {m.home_team} x {m.away_team} | Kickoff: {local_str} | Competition: {m.competition or 'Unknown'}\n"

        # 2. Fetch news articles from Google News RSS Search feed
        query = (
            'livemode OR '
            '("onde ver" OR "transmissão" OR "transmissões" OR "transmite" OR "transmitir" OR "em direto" OR "em directo" OR "canal" OR "dazn" OR "tvi" OR "sport tv" OR "sporttv" OR "sporting tv") '
            '(benfica OR sporting OR porto OR "canal 11") '
            'when:7d'
        )
        encoded_query = urllib.parse.quote(query)
        rss_url = f"https://news.google.com/rss/search?q={encoded_query}&hl=pt-PT&gl=PT&ceid=PT:pt"
        
        logger.info(f"Gemini Scraper: Fetching news RSS from {rss_url}")
        
        req = urllib.request.Request(
            rss_url,
            headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36'}
        )
        
        try:
            import asyncio
            loop = asyncio.get_event_loop()
            xml_data = await loop.run_in_executor(
                None, 
                lambda: urllib.request.urlopen(req, timeout=10).read()
            )
        except Exception as e:
            logger.error(f"Gemini Scraper: Failed to fetch RSS feed: {e}")
            return []
            
        try:
            root = ET.fromstring(xml_data)
            items = root.findall('.//item')
        except Exception as e:
            logger.error(f"Gemini Scraper: Failed to parse XML: {e}")
            return []

        # Deduplicate and extract news items
        seen_titles = set()
        news_items = []
        crawl_count = 0
        max_crawls = 4

        try:
            from googlenewsdecoder import gnewsdecoder
        except ImportError:
            gnewsdecoder = None
            logger.warning("Gemini Scraper: googlenewsdecoder package not found. Offline decoding disabled.")

        for item in items:
            title = item.find('title').text if item.find('title') is not None else ""
            pub_date = item.find('pubDate').text if item.find('pubDate') is not None else ""
            link = item.find('link').text if item.find('link') is not None else ""
            description = item.find('description').text if item.find('description') is not None else ""
            
            if not title or title in seen_titles:
                continue
            seen_titles.add(title)

            # Clean HTML wrappers from description if bs4 is available
            cleaned_desc = description
            try:
                from bs4 import BeautifulSoup
                soup = BeautifulSoup(description, "html.parser")
                cleaned_desc = soup.get_text()
            except ImportError:
                pass

            # Detect high-relevance broadcast articles for deep crawling
            is_high_relevance = False
            t_lower = title.lower()
            has_team = any(t in t_lower for t in ["sporting", "benfica", "porto"])
            has_keywords = any(k in t_lower for k in ["dazn", "canal", "transmit", "transmiss", "onde ver", "grelha", "amigav", "particular", "pre-epoc", "pre-époc"])
            if has_team and has_keywords:
                is_high_relevance = True

            # If high relevance and decoder is available, fetch the full article page body text
            if is_high_relevance and gnewsdecoder and crawl_count < max_crawls:
                try:
                    decoded = gnewsdecoder(link)
                    if decoded.get("status"):
                        decoded_url = decoded["decoded_url"]
                        logger.info(f"Gemini Scraper: Deep crawling high-relevance article: {title} ({decoded_url})")
                        
                        # Fetch the target website page content async
                        async with httpx.AsyncClient(timeout=12) as client:
                            res = await client.get(
                                decoded_url,
                                headers={'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'}
                            )
                            if res.status_code == 200:
                                page_soup = BeautifulSoup(res.text, "html.parser")
                                for tag in page_soup(["script", "style", "header", "footer", "nav"]):
                                    tag.decompose()
                                # Clean and extract body paragraphs, lists, and headers
                                body_text = ' '.join([p.get_text().strip() for p in page_soup.find_all(['p', 'span', 'li', 'h1', 'h2', 'h3']) if p.get_text().strip()])
                                if len(body_text) > 100:
                                    cleaned_desc = body_text[:1600]
                                    crawl_count += 1
                                    logger.info(f"Gemini Scraper: Successfully deep-crawled article content (length: {len(body_text)})")
                except Exception as crawl_err:
                    logger.warning(f"Gemini Scraper: Failed to deep crawl article '{title}': {crawl_err}")
            
            # Format date for the prompt context (e.g. "[Published: 2026-07-08]")
            parsed_pub_date = pub_date
            try:
                # Parse RSS pubDate (usually RFC 822/1123: "Wed, 08 Jul 2026 11:16:00 GMT")
                dt = datetime.strptime(pub_date, "%a, %d %b %Y %H:%M:%S %Z")
                parsed_pub_date = dt.strftime("%Y-%m-%d")
            except Exception:
                pass

            news_items.append({
                "title": title,
                "pub_date": parsed_pub_date,
                "description": cleaned_desc[:1600],  # Allow larger snippet for crawled items
                "link": link
            })

        logger.info(f"Gemini Scraper: Retrieved {len(news_items)} unique news items.")

        if not news_items:
            return []

        # 3. Batch items into groups of 15 to respect the 15 RPM Free Tier limit
        batches = [news_items[i:i + 15] for i in range(0, len(news_items), 15)]
        extracted_matches = []

        # Today's reference date for the prompt context
        today_ref = datetime.now(LISBON_TZ).strftime("%Y-%m-%d")

        async with httpx.AsyncClient() as client:
            for idx, batch in enumerate(batches):
                logger.info(f"Gemini Scraper: Processing news batch {idx+1}/{len(batches)} ({len(batch)} items)...")
                
                # Build the batched articles text block
                articles_block = ""
                for j, article in enumerate(batch):
                    articles_block += f"[{j+1}] [Published: {article['pub_date']}] Title: {article['title']}\n"
                    if article['description']:
                        articles_block += f"    Snippet: {article['description']}\n"
                
                prompt = f"""You are a sports television guide parser.
Analyze the following list of Portuguese news articles and match them to our list of Confirmed Matches.
For each news article, you are provided with its title, description, and publication date (e.g., "[Published: 2026-07-08]").
Today's reference date in Europe/Lisbon is {today_ref}.

Confirmed Matches List:
{confirmed_matches_block}

Your task is to identify if the news articles mention any of the Confirmed Matches from the list above.
If a match is mentioned, extract the broadcasting channels or streaming platforms showing it.

CRITICAL ARCHITECTURE GUARDRAILS:
- Do NOT generate or create new matches. You can only reference Match IDs from the Confirmed Matches list.
- Compare publication dates and relative dates (like "hoje", "amanhã") to match to the correct Confirmed Match.
- Only extract broadcasting channels if they are explicitly mentioned in the article text for that match. Do not extract news site names or generic sources.
- Do NOT extract DAZN for World Cup (Mundial) matches as DAZN does not broadcast the World Cup in Portugal.

Output MUST be a single, valid JSON array containing only objects with:
- "match_id": The integer ID of the matched Confirmed Match
- "channels": A list of broadcasting TV channels or streaming platforms (e.g. ["BTV", "SIC", "TVI", "Sport TV 1", "DAZN 1"])

Example Output:
[
  {{"match_id": 1234567, "channels": ["SIC", "SPORT TV 1"]}}
]

If no matches are found, return: []
Do not write any commentary, explanations, markdown wrappers, or code blocks. Return only the raw JSON.
"""

                # Call Gemini generateContent API
                gemini_url = f"https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-lite:generateContent?key={settings.GEMINI_API_KEY}"
                payload = {
                    "contents": [{
                        "parts": [{
                            "text": prompt
                        }]
                    }],
                    "generationConfig": {
                        "responseMimeType": "application/json",
                        "temperature": 0.1
                    }
                }

                try:
                    res = await client.post(gemini_url, json=payload, timeout=25)
                    if res.status_code != 200:
                        logger.error(f"Gemini API Error (status {res.status_code}): {res.text}")
                        continue
                    
                    response_json = res.json()
                    candidates = response_json.get("candidates", [])
                    if not candidates:
                        continue
                    
                    text_content = candidates[0].get("content", {}).get("parts", [{}])[0].get("text", "").strip()
                    if not text_content:
                        continue

                    # Parse extracted matches
                    batch_matches = json.loads(text_content)
                    if isinstance(batch_matches, list):
                        for m in batch_matches:
                            extracted_matches.append(m)
                    else:
                        logger.warning(f"Gemini Scraper: Expected list of matches, got: {type(batch_matches)}")
                except Exception as e:
                    logger.error(f"Gemini Scraper: Failed to parse batch {idx+1}: {e}")

        logger.info(f"Gemini Scraper: Extracted {len(extracted_matches)} match enrichments from news articles.")

        # 4. Convert extracted matches to RawEvents using the original MATCH details
        events = []
        
        # Build an ID mapping for quick lookup
        match_map = {m.id: m for m in candidate_matches}
        
        for enrichment in extracted_matches:
            match_id = enrichment.get("match_id")
            channels = enrichment.get("channels", [])

            if not match_id or not channels:
                continue

            orig_match = match_map.get(match_id)
            if not orig_match:
                logger.info(f"Gemini Scraper: Match ID {match_id} not found in candidates list. Discarding.")
                continue

            # Yield RawEvent for each broadcasting channel
            for channel in channels:
                channel_clean = channel.strip()
                channel_upper = channel_clean.upper()
                
                # Normalize channels to match database display standards
                if "LIVEMODE" in channel_upper:
                    channel_clean = "LivemodeTV"
                elif "BTV" in channel_upper or "BENFICA TV" in channel_upper:
                    channel_clean = "Benfica TV"
                elif "DAZN" in channel_upper:
                    channel_clean = "DAZN 1"

                # Check rights matrix
                if not is_channel_allowed_for_competition(channel_clean, orig_match.competition or "", orig_match.home_team):
                    logger.info(f"Gemini Scraper: Discarding {channel_clean} for match {orig_match.home_team} vs {orig_match.away_team} under {orig_match.competition} (no broadcast rights)")
                    continue

                title = f"{orig_match.home_team} x {orig_match.away_team} (Direto)"
                events.append(
                    RawEvent(
                        title=title,
                        start_time=orig_match.kickoff_time,
                        end_time=None,
                        channel=channel_clean,
                        competition=orig_match.competition,
                        extra={
                            "description": f"Transmissão confirmada via Notícias.",
                            "source": "news",
                            "start_time": orig_match.kickoff_time,
                        }
                    )
                )

        logger.info(f"Gemini Scraper: Generated {len(events)} RawEvents for scheduler upsert.")
        return events
