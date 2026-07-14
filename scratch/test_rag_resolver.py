import asyncio
import sys
import os
from datetime import datetime, timezone
import logging
import urllib.request
import urllib.parse
import xml.etree.ElementTree as ET
import httpx
import json
import zoneinfo

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger("rag_test")

# Add backend to path
sys.path.insert(0, os.path.abspath("backend"))
from app.config import settings

async def resolve_placeholder_with_gemini(competition: str, channel: str, kickoff_time: datetime) -> tuple[str, str] | None:
    date_str = kickoff_time.strftime("%Y-%m-%d")
    query = f'"{competition}" OR "hoje pode ver em direto"'
    encoded_query = urllib.parse.quote(query)
    rss_url = f"https://news.google.com/rss/search?q={encoded_query}&hl=pt-PT&gl=PT&ceid=PT:pt"
    
    logger.info(f"RAG Resolver: Searching news RSS for placeholder: {rss_url}")
    req = urllib.request.Request(
        rss_url,
        headers={'User-Agent': 'Mozilla/5.0'}
    )
    
    try:
        xml_data = urllib.request.urlopen(req, timeout=8).read()
        root = ET.fromstring(xml_data)
        items = root.findall('.//item')
    except Exception as e:
        logger.warning(f"RAG Resolver: Failed to fetch RSS feed: {e}")
        return None

    if not items:
        return None

    articles = []
    seen_links = set()
    
    try:
        from googlenewsdecoder import gnewsdecoder
    except ImportError:
        gnewsdecoder = None

    for item in items[:15]:
        title = item.find('title').text if item.find('title') is not None else ""
        link = item.find('link').text if item.find('link') is not None else ""
        desc = item.find('description').text if item.find('description') is not None else ""
        
        if link in seen_links:
            continue
        seen_links.add(link)
        
        try:
            from bs4 import BeautifulSoup
            soup = BeautifulSoup(desc, "html.parser")
            desc = soup.get_text()
        except ImportError:
            pass
            
        is_guide = "hoje pode ver em direto" in title.lower() or "jogos na tv" in title.lower() or "jogos de hoje" in title.lower()
        body_text = ""
        if is_guide and gnewsdecoder:
            try:
                decoded = gnewsdecoder(link)
                if decoded.get("status"):
                    decoded_url = decoded["decoded_url"]
                    async with httpx.AsyncClient(timeout=8) as client:
                        res = await client.get(
                            decoded_url,
                            headers={'User-Agent': 'Mozilla/5.0'}
                        )
                        if res.status_code == 200:
                            page_soup = BeautifulSoup(res.text, "html.parser")
                            for tag in page_soup(["script", "style", "header", "footer", "nav"]):
                                tag.decompose()
                            body_text = ' '.join([p.get_text().strip() for p in page_soup.find_all(['p', 'span', 'li', 'h1', 'h2', 'h3']) if p.get_text().strip()])
                            body_text = body_text[:1500]
            except Exception as ce:
                logger.debug(f"RAG Resolver: Failed to deep crawl article: {ce}")

        articles.append({
            "title": title,
            "snippet": body_text or desc[:500]
        })

    articles_context = ""
    for idx, art in enumerate(articles[:6]):
        articles_context += f"Article [{idx+1}]: {art['title']}\nSnippet: {art['snippet']}\n\n"

    lisbon_tz = zoneinfo.ZoneInfo("Europe/Lisbon")
    kickoff_local = kickoff_time.replace(tzinfo=timezone.utc).astimezone(lisbon_tz)
    local_time_str = kickoff_local.strftime("%H:%M")
    local_date_str = kickoff_local.strftime("%Y-%m-%d")

    prompt = f"""You are a sports television scheduling resolver.
Your task is to identify the actual teams playing in a match based on the provided news articles and search snippets.

Target Match details:
- Competition: {competition}
- Channel: {channel}
- Date: {local_date_str} (yyyy-mm-dd)
- Lisbon local Kickoff Time: {local_time_str} (24-hour format)

Analyze the articles below and find the specific matchup (home team and away team) scheduled for this exact date, time (or closest time, matching the channel and competition).
Note: Match times in Portuguese newspaper listings (like A Bola, Record) are in local Lisbon time.

Articles:
{articles_context}

Output MUST be a single JSON object containing:
- "home_team": The resolved Home Team name (Title Case, normalized, e.g. "França", "Benfica")
- "away_team": The resolved Away Team name (Title Case, normalized, e.g. "Nova Zelândia", "Villarreal")

If you cannot find the exact matchup, return null.
Do not write any markdown code blocks, return only raw JSON.
"""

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
        async with httpx.AsyncClient() as client:
            res = await client.post(gemini_url, json=payload, timeout=15)
            if res.status_code == 200:
                res_json = res.json()
                candidates = res_json.get("candidates", [])
                if candidates:
                    text = candidates[0].get("content", {}).get("parts", [{}])[0].get("text", "").strip()
                    if text:
                        data = json.loads(text)
                        return data
    except Exception as e:
        logger.warning(f"RAG Resolver: Gemini API call failed: {e}")

    return None

async def test():
    time_1 = datetime(2026, 7, 13, 13, 50, tzinfo=timezone.utc)
    time_2 = datetime(2026, 7, 13, 16, 20, tzinfo=timezone.utc)
    
    print("\n--- Testing RAG Resolver for Meia-Final 1 (13:50 UTC / 14:50 Lisbon) ---")
    res1 = await resolve_placeholder_with_gemini("World Rugby U20 Trophy 2026", "SPORT TV 4", time_1)
    print(f"Result 1: {res1}")
    
    print("\n--- Testing RAG Resolver for Meia-Final 2 (16:20 UTC / 17:20 Lisbon) ---")
    res2 = await resolve_placeholder_with_gemini("World Rugby U20 Trophy 2026", "SPORT TV 4", time_2)
    print(f"Result 2: {res2}")

if __name__ == "__main__":
    asyncio.run(test())
