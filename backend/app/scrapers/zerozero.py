import logging
import re
import urllib.parse
from datetime import datetime, timezone
import zoneinfo
import httpx
from bs4 import BeautifulSoup

from app.scrapers.base import BaseScraper, RawEvent

logger = logging.getLogger(__name__)

# List of target channel IDs to scrape on ZeroZero
ZEROZERO_CHANNELS = [
    {"id": 6, "name": "TVI"},
    {"id": 5, "name": "SIC"},
    {"id": 2, "name": "RTP 1"},
    {"id": 227, "name": "RTP 3"},
    {"id": 259, "name": "Canal 11"},
    {"id": 228, "name": "SportTV +"},
    {"id": 1, "name": "SportTV 1"},
    {"id": 26, "name": "SportTV 2"},
    {"id": 28, "name": "SportTV 3"},
    {"id": 115, "name": "SportTV 4"},
    {"id": 213, "name": "SportTV 5"},
    {"id": 282, "name": "SportTV 6"},
    {"id": 214, "name": "Sporting Tv"},
    {"id": 229, "name": "Benfica TV"},
    {"id": 242, "name": "Eleven Sports 1"},
    {"id": 243, "name": "Eleven Sports 2"},
    {"id": 244, "name": "Eleven Sports 3"},
    {"id": 245, "name": "Eleven Sports 4"},
    {"id": 247, "name": "Eleven Sports 5"},
    {"id": 248, "name": "Eleven Sports 6"},
    {"id": 240, "name": "Online"},
]

HEADERS = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36",
    "Accept": "text/html,application/xhtml+xml,application/xml;q=0.9,image/avif,image/webp,image/apng,*/*;q=0.8,application/signed-exchange;v=b3;q=0.7",
    "Accept-Language": "pt-PT,pt;q=0.9,en-US;q=0.8,en;q=0.7",
    "Accept-Encoding": "gzip, deflate, br",
    "Connection": "keep-alive",
    "Upgrade-Insecure-Requests": "1",
    "Sec-Ch-Ua": '"Not_A Brand";v="8", "Chromium";v="120", "Google Chrome";v="120"',
    "Sec-Ch-Ua-Mobile": "?0",
    "Sec-Ch-Ua-Platform": '"Windows"',
    "Sec-Fetch-Dest": "document",
    "Sec-Fetch-Mode": "navigate",
    "Sec-Fetch-Site": "none",
    "Sec-Fetch-User": "?1",
    "Cache-Control": "max-age=0",
}


def normalize_zerozero_channel(title: str, id_canal: int) -> str:
    t = title.upper().strip()
    
    if id_canal == 229:
        return "Benfica TV"
    if id_canal == 214:
        return "Sporting TV"
    if id_canal == 259:
        return "Canal 11"
    if id_canal == 228:
        return "SPORT TV+"
    if id_canal == 1:
        return "SPORT TV1"
    if id_canal == 26:
        return "SPORT TV2"
    if id_canal == 28:
        return "SPORT TV3"
    if id_canal == 115:
        return "SPORT TV4"
    if id_canal == 213:
        return "SPORT TV5"
    if id_canal == 282:
        return "SPORT TV6"
    if id_canal == 6:
        return "TVI"
    if id_canal == 5:
        return "SIC"
    if id_canal == 2:
        return "RTP1"
    if id_canal == 227:
        return "RTP3"
        
    if "BENFICA" in t:
        return "Benfica TV"
    if "SPORTING" in t:
        return "Sporting TV"
    if "CANAL 11" in t:
        return "Canal 11"
    if "SPORTTV +" in t or "SPORT TV +" in t:
        return "SPORT TV+"
    if "SPORTTV 1" in t or "SPORT TV 1" in t:
        return "SPORT TV1"
    if "SPORTTV 2" in t or "SPORT TV 2" in t:
        return "SPORT TV2"
    if "SPORTTV 3" in t or "SPORT TV 3" in t:
        return "SPORT TV3"
    if "SPORTTV 4" in t or "SPORT TV 4" in t:
        return "SPORT TV4"
    if "SPORTTV 5" in t or "SPORT TV 5" in t:
        return "SPORT TV5"
    if "SPORTTV 6" in t or "SPORT TV 6" in t:
        return "SPORT TV6"
    if "SPORTTV 7" in t or "SPORT TV 7" in t:
        return "SPORT TV7"
    if "ELEVEN" in t or "DAZN" in t:
        m = re.search(r"(\d)", t)
        if m:
            return f"DAZN {m.group(1)}"
        return "DAZN 1"
    if "TVI" in t:
        return "TVI"
    if "SIC" in t:
        return "SIC"
    if "RTP 1" in t or "RTP1" in t:
        return "RTP1"
    if "RTP 2" in t or "RTP2" in t:
        return "RTP2"
    if "RTP 3" in t or "RTP3" in t:
        return "RTP3"
        
    return title


class ZeroZeroScraper(BaseScraper):
    name = "zerozero"

    async def fetch_schedule(self, target_date: datetime | None = None) -> list[RawEvent]:
        events = []
        lisbon_tz = zoneinfo.ZoneInfo("Europe/Lisbon")

        async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
            for ch in ZEROZERO_CHANNELS:
                cid = ch["id"]
                cname = ch["name"]
                url = f"https://www.zerozero.pt/zapping.php?id_canal={cid}"
                logger.info(f"ZeroZero: Fetching schedule for {cname} from {url}")
                
                try:
                    res = await client.get(url, headers=HEADERS)
                    if res.status_code != 200:
                        logger.error(f"ZeroZero: Failed to fetch {cname}: status {res.status_code}")
                        continue
                        
                    soup = BeautifulSoup(res.text, "html.parser")
                    tables = soup.find_all("table")
                    if not tables:
                        logger.debug(f"ZeroZero: No schedule tables found for {cname}")
                        continue
                        
                    for table in tables:
                        # Find the nearest preceding header element to detect the sport type
                        sport_header = "Futebol"
                        prev = table.find_previous(["h2", "h3", "div"])
                        while prev:
                            if prev.name in ["h2", "h3"]:
                                txt = prev.get_text(strip=True)
                                if txt:
                                    sport_header = txt
                                    break
                            txt = prev.get_text(strip=True)
                            if txt in ["Futebol", "Futsal", "Futebol de Praia", "Hóquei em Patins", "Andebol", "Basquetebol", "Voleibol"]:
                                sport_header = txt
                                break
                            prev = prev.find_previous(["h2", "h3", "div"])

                        rows = table.find_all("tr")
                        for row in rows[1:]:  # Skip header row
                            cols = row.find_all("td")
                            if len(cols) < 11:
                                continue
                                
                            # Exclude deferred/replay broadcasts (marked with '(Dif)' or 'Dif')
                            date_td_text = cols[0].text
                            if "dif" in date_td_text.lower():
                                continue
                                
                            # Extract exact datetime from the date link's href parameter
                            date_a = cols[0].find("a")
                            if not date_a:
                                continue
                            href = date_a.get("href", "")
                            parsed_url = urllib.parse.urlparse(href)
                            params = urllib.parse.parse_qs(parsed_url.query)
                            data_param = params.get("data", [None])[0]
                            if not data_param:
                                continue
                                
                            try:
                                # Parse datetime local to Lisbon
                                dt_local = datetime.strptime(data_param, "%Y-%m-%d %H:%M:%S").replace(tzinfo=lisbon_tz)
                                # Convert to UTC naive
                                start_time = dt_local.astimezone(timezone.utc).replace(tzinfo=None)
                            except Exception as e:
                                logger.warning(f"ZeroZero: Failed to parse date '{data_param}': {e}")
                                continue
                                
                            # Extract home/away teams
                            home_td = row.find("td", class_="home")
                            away_td = row.find("td", class_="away")
                            if not home_td or not away_td:
                                continue
                            home_team = home_td.text.strip()
                            away_team = away_td.text.strip()
                            
                            # Extract channel name from the TV logo
                            img_el = cols[9].find("img")
                            parsed_channel = img_el.get("title") or img_el.get("alt") if img_el else cname
                            normalized_channel = normalize_zerozero_channel(parsed_channel, cid)
                            
                            # Extract competition name
                            comp_td = row.find("td", class_="text")
                            competition = comp_td.text.strip() if comp_td else ""
                            
                            # Prefix competition with sport if necessary for sport detection
                            sport_header_lower = sport_header.lower()
                            for s_keyword in ["futsal", "basquetebol", "andebol", "hóquei", "hoquei", "voleibol", "futebol de praia", "rugby"]:
                                if s_keyword in sport_header_lower and s_keyword not in competition.lower():
                                    prefix = s_keyword.capitalize()
                                    if s_keyword == "hoquei" or s_keyword == "hóquei":
                                        prefix = "Hóquei"
                                    competition = f"{prefix} - {competition}"
                                    break

                            # Build event fields
                            title = f"{home_team} x {away_team} (Direto)"
                            
                            events.append(
                                RawEvent(
                                    title=title,
                                    start_time=start_time,
                                    end_time=None,
                                    channel=normalized_channel,
                                    competition=competition,
                                    extra={
                                        "description": "",
                                        "sub_title": "",
                                        "channel": normalized_channel,
                                        "source": "zerozero",
                                        "start_time": start_time,
                                    }
                                )
                            )
                except Exception as e:
                    logger.error(f"ZeroZero: Error parsing channel {cname}: {e}")

        logger.info(f"ZeroZero: Parsed {len(events)} events")
        return events
