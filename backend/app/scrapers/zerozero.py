import logging
import asyncio
import re
import urllib.parse
from datetime import datetime, timezone, timedelta
from dataclasses import replace
import zoneinfo
import httpx
from bs4 import BeautifulSoup

from app.scrapers.base import BaseScraper, RawEvent
from app.kickoff import extract_fixture_details, fixture_id_from_url, detect_squad, kickoff_on_url_date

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
    # A query filter is not evidence for a row's broadcaster. Rows can contain
    # other channels; only their own logo/title is authoritative.
    if "BENFICA" in t:
        return "Benfica TV"
    if "SPORTING" in t:
        return "Sporting TV"
    if "CANAL 11" in t:
        return "Canal 11"
    if "SPORTTV +" in t or "SPORT TV +" in t or "SPORT TV+" in t:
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
        return "DAZN Online"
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


def kickoff_matches_url(kickoff, url):
    """The fixture URL is dated (/jogo/YYYY-MM-DD-...); page data for another date is not this fixture."""
    dated = re.search(r'/jogo/(\d{4}-\d{2}-\d{2})-', url or '')
    if not dated:
        return True
    try:
        local_day = kickoff.astimezone(zoneinfo.ZoneInfo('Europe/Lisbon')).date()
        return local_day == datetime.strptime(dated.group(1), '%Y-%m-%d').date()
    except ValueError:
        return False


def kickoff_from_url_and_page(local_kickoff, url, broadcast_start):
    """Kickoff rebuilt from the URL date + page wall-clock time (see kickoff_on_url_date),
    accepted only within 3 hours of the TV listing's start. UTC-aware or None."""
    kickoff = kickoff_on_url_date(local_kickoff, url)
    if kickoff is None:
        return None
    broadcast = broadcast_start.replace(tzinfo=timezone.utc) if broadcast_start.tzinfo is None else broadcast_start
    if abs((kickoff - broadcast).total_seconds()) > 3 * 3600:
        return None
    return kickoff


# What zerozero answered in the last run, for the CI summary (see scrape_and_export.report_run).
DIAGNOSTICS = {}


def _blocked(response):
    """Cloudflare/anti-bot challenge pages instead of real content."""
    text = response.text[:4000].lower()
    return 'just a moment' in text or 'cf-chl' in text or 'challenge-platform' in text


class ZeroZeroScraper(BaseScraper):
    name = "zerozero"

    async def fetch_schedule(self, target_date: datetime | None = None) -> list[RawEvent]:
        events = []
        lisbon_tz = zoneinfo.ZoneInfo("Europe/Lisbon")
        DIAGNOSTICS.clear()
        DIAGNOSTICS.update(guide_pages=0, guide_ok=0, guide_blocked=0, guide_status={}, guide_errors=0,
                           fixture_pages=0, fixture_verified=0, fixture_blocked=0, fixture_status={},
                           fixture_no_data=0, fixture_inconsistent=0, fixture_errors=0, rows=0)

        async with httpx.AsyncClient(timeout=30.0, follow_redirects=True) as client:
            # The unfiltered guide includes streaming platforms and newly added
            # broadcasters absent from the legacy channel list.
            for ch in [{"id": None, "name": "All broadcasters"}, *ZEROZERO_CHANNELS]:
                cid = ch["id"]
                cname = ch["name"]
                url = "https://www.zerozero.pt/zapping.php" + (f"?id_canal={cid}" if cid else "")
                logger.info(f"ZeroZero: Fetching schedule for {cname} from {url}")
                
                try:
                    DIAGNOSTICS['guide_pages'] += 1
                    res = await client.get(url, headers=HEADERS)
                    codes = DIAGNOSTICS['guide_status']
                    codes[res.status_code] = codes.get(res.status_code, 0) + 1
                    if _blocked(res):
                        DIAGNOSTICS['guide_blocked'] += 1
                        logger.error(f"ZeroZero: {cname} answered with an anti-bot challenge (status {res.status_code})")
                        continue
                    if res.status_code != 200:
                        logger.error(f"ZeroZero: Failed to fetch {cname}: status {res.status_code}")
                        continue
                    DIAGNOSTICS['guide_ok'] += 1
                        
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
                            fixture_link = row.select_one('a[href*="/jogo/"]')
                            fixture_url = urllib.parse.urljoin(url, fixture_link['href']) if fixture_link else None
                            
                            # Extract channel name from the TV logo
                            logo_names = [img.get('title') or img.get('alt') or '' for img in cols[9].find_all('img')]
                            row_channels = list(dict.fromkeys(normalize_zerozero_channel(name, 0) for name in logo_names if name.strip()))
                            if not row_channels:
                                continue
                            normalized_channel = row_channels[0]
                            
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
                                        "source_url": url,
                                        "original_row": row.get_text(' ', strip=True),
                                        "programme_type": "fixture_listing",
                                        "start_time": start_time,
                                        "fixture_url": fixture_url,
                                        "fixture_id": fixture_id_from_url(fixture_url),
                                        "home_team": home_team,
                                        "away_team": away_team,
                                    }
                                )
                            )
                            first = events[-1]
                            for other_channel in row_channels[1:]:
                                events.append(replace(first, channel=other_channel,
                                    extra={**first.extra, 'channel': other_channel}))
                except Exception as e:
                    DIAGNOSTICS['guide_errors'] += 1
                    logger.error(f"ZeroZero: Error parsing channel {cname}: {e}")

        # A zapping row is a broadcast schedule. Only the actual fixture's
        # SportsEvent startDate is accepted as kickoff evidence.
        semaphore = asyncio.Semaphore(6)
        cache = {}
        now = datetime.now(timezone.utc)
        async with httpx.AsyncClient(timeout=20, follow_redirects=True) as client:
            async def verify(url, event):
                async with semaphore:
                    DIAGNOSTICS['fixture_pages'] += 1
                    try:
                        response = await client.get(url, headers=HEADERS)
                        codes = DIAGNOSTICS['fixture_status']
                        codes[response.status_code] = codes.get(response.status_code, 0) + 1
                        if _blocked(response):
                            DIAGNOSTICS['fixture_blocked'] += 1
                            return None
                        response.raise_for_status()
                        details = extract_fixture_details(response.text,
                            event.extra['home_team'], event.extra['away_team'])
                        if not details:
                            DIAGNOSTICS['fixture_no_data'] += 1
                            return None
                        kickoff = kickoff_from_url_and_page(details.get('local_kickoff'), url, event.start_time)
                        if kickoff is None:
                            DIAGNOSTICS['fixture_inconsistent'] += 1
                            logger.warning(f"ZeroZero: {url} kickoff time not consistent with its TV listing; ignored")
                            return None
                        DIAGNOSTICS['fixture_verified'] += 1
                        return {**details, 'kickoff': kickoff}
                    except (httpx.HTTPError, ValueError):
                        DIAGNOSTICS['fixture_errors'] += 1
                        return None
            for event in events:
                broadcast = event.start_time.replace(tzinfo=timezone.utc) if event.start_time.tzinfo is None else event.start_time
                if not now - timedelta(days=1) <= broadcast <= now + timedelta(days=31):
                    continue
                url = event.extra.get('fixture_url')
                if url and url not in cache:
                    cache[url] = asyncio.create_task(verify(url, event))
            if cache:
                await asyncio.gather(*cache.values())
            for event in events:
                url = event.extra.get('fixture_url')
                details = cache[url].result() if url in cache else None
                if details:
                    event.extra['broadcast_start_time'] = event.start_time.isoformat()
                    event.start_time = details['kickoff']
                    event.extra.update(kickoff_verified=True, kickoff_source_url=url)
                    # Competition and squad come from the listing row: the page's
                    # organizer field is scrambled per request.
                    gender = details['gender']
                    if re.search(r'\bliga\s+bpi\b', event.competition or '', re.I):
                        gender = 'Feminino'
                    event.extra.update(sport=details['sport'], gender=gender,
                        squad=detect_squad(event.competition),
                        classification_verified=bool(details['sport'] and gender))

        DIAGNOSTICS['rows'] = len(events)
        logger.info(f"ZeroZero: Parsed {len(events)} events; fixture times independently checked")
        return events
