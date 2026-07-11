import logging
import json
import urllib.request
import urllib.parse
import xml.etree.ElementTree as ET
from datetime import datetime, timezone
import zoneinfo
import httpx

from app.config import settings
from app.scrapers.base import BaseScraper, RawEvent
from app.filtering import is_channel_allowed_for_competition

logger = logging.getLogger(__name__)

# Lisbon timezone definition
LISBON_TZ = zoneinfo.ZoneInfo("Europe/Lisbon")

class NewsScraper(BaseScraper):
    """
    Scraper that fetches football news via Google News RSS Search feed
    and extracts transmission schedules using Gemini 1.5 Flash Free Tier.
    """
    
    name = "news"

    async def fetch_schedule(self, target_date: datetime | None = None) -> list[RawEvent]:
        if not settings.GEMINI_API_KEY:
            logger.warning("Gemini Scraper: GEMINI_API_KEY settings not configured. Skipping news scrape.")
            return []

        # 1. Fetch news articles from Google News RSS Search feed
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
            # RSS Fetching via sync urllib (safe and unblocked)
            # Running inside run_in_executor to avoid blocking the async event loop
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

        # 2. Batch items into groups of 15 to respect the 15 RPM Free Tier limit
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
Analyze the following list of Portuguese news articles and extract any UPCOMING sports match broadcasts mentioned in them.
For each article, you are provided with its title, description, and publication date (e.g., "[Published: 2026-07-08]").
Use the publication date of each article to resolve relative date expressions (such as "hoje", "amanhã", "esta quinta-feira", "no próximo sábado") to the exact date of the match.
Today's reference date in Europe/Lisbon is {today_ref}.

For each extracted match broadcast, return a JSON object with:
- "home_team": Home Team name (normalized, e.g. "Benfica" instead of "SL Benfica")
- "away_team": Away Team name (normalized, e.g. "St. Gallen" instead of "FC St. Gallen")
- "sport": "futebol", "futsal", or "outro"
- "gender": "Masculino" or "Feminino"
- "competition": Competition name (e.g. "UEFA Europa League", "Liga Portugal", or null if not specified)
- "kickoff_time": "YYYY-MM-DDTHH:MM:SS" (in Lisbon timezone). If kickoff time is not specified but only the date is known, use "YYYY-MM-DDT00:00:00". If the kickoff time is in the past compared to the publication date, discard it.
- "channels": A list of broadcasting TV channels or streaming platforms (e.g. ["BTV", "SIC", "LivemodeTV"], ["TVI", "Sport TV 1"], ["DAZN 1"]). Only extract actual broadcasters. Do NOT extract DAZN for World Cup (Mundial) matches as DAZN does not broadcast the World Cup in Portugal. Do not mistake the news publisher (such as DAZN, Flashscore, or a newspaper) for a broadcasting channel.

Output MUST be a single, valid JSON array containing only these match objects.
If no upcoming match broadcasts are mentioned in any of the articles, return an empty array: []
Do not write any commentary, explanations, markdown wrappers, or code blocks. Return only the raw JSON.

Articles to analyze:
{articles_block}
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
                            # Attach original source article reference if matched
                            m["_source_batch"] = batch
                            extracted_matches.append(m)
                    else:
                        logger.warning(f"Gemini Scraper: Expected list of matches, got: {type(batch_matches)}")
                except Exception as e:
                    logger.error(f"Gemini Scraper: Failed to parse batch {idx+1}: {e}")

        logger.info(f"Gemini Scraper: Extracted {len(extracted_matches)} matches from news articles.")

        # 3. Convert extracted matches to RawEvents
        events = []
        for match in extracted_matches:
            home = match.get("home_team")
            away = match.get("away_team")
            kickoff_str = match.get("kickoff_time")
            sport = match.get("sport", "futebol")
            gender = match.get("gender", "Masculino")
            competition = match.get("competition")
            channels = match.get("channels", [])

            if not home or not away or not kickoff_str or not channels:
                continue

            # Parse kickoff time
            try:
                if "T" in kickoff_str:
                    dt_local = datetime.strptime(kickoff_str, "%Y-%m-%dT%H:%M:%S").replace(tzinfo=LISBON_TZ)
                else:
                    dt_local = datetime.strptime(kickoff_str, "%Y-%m-%d").replace(tzinfo=LISBON_TZ)
                
                # Convert to naive UTC datetime
                start_time = dt_local.astimezone(timezone.utc).replace(tzinfo=None)
            except Exception as e:
                logger.warning(f"Gemini Scraper: Error parsing kickoff string '{kickoff_str}': {e}")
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
                if not is_channel_allowed_for_competition(channel_clean, competition or "", home):
                    logger.info(f"Gemini Scraper: Discarding {channel_clean} for match {home} vs {away} under {competition} (no broadcast rights)")
                    continue

                title = f"{home} x {away} (Direto)"
                events.append(
                    RawEvent(
                        title=title,
                        start_time=start_time,
                        end_time=None,
                        channel=channel_clean,
                        competition=competition,
                        extra={
                            "description": f"Transmissão confirmada via Notícias. Desporto: {sport} ({gender}).",
                            "source": "news",
                            "start_time": start_time,
                        }
                    )
                )

        logger.info(f"Gemini Scraper: Generated {len(events)} RawEvents for scheduler upsert.")
        return events
