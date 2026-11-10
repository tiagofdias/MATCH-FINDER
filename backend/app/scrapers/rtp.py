"""Confirmed RTP digital broadcasts from RTP's own transmission calendar."""
import logging
import re
from datetime import datetime, timezone
from zoneinfo import ZoneInfo

import httpx
from bs4 import BeautifulSoup

from app.scrapers.base import BaseScraper, RawEvent

logger = logging.getLogger(__name__)
MONTHS = ['janeiro', 'fevereiro', 'março', 'abril', 'maio', 'junho',
          'julho', 'agosto', 'setembro', 'outubro', 'novembro', 'dezembro']


class RTPScraper(BaseScraper):
    name = 'rtp'
    url = 'https://arena.rtp.pt/transmissoes/'

    def parse_schedule(self, html, now=None):
        now = now or datetime.now(ZoneInfo('Europe/Lisbon'))
        soup = BeautifulSoup(html, 'html.parser')
        events, seen = [], set()
        for card in soup.select('.schedule'):
            title_el = card.select_one('.schedule-title')
            day = card.select_one('.schedule-day')
            hour = card.select_one('.schedule-start-hour')
            month = card.find_previous('h2', class_='schedule-month-name')
            link = card.find('a', href=True)
            if not all([title_el, day, hour, month, link]):
                continue
            title = title_el.get_text(' ', strip=True)
            if not re.search(r'\s+(?:vs\.?|x|–|—|-)\s+', title, re.I):
                continue
            title = re.sub(r'\s+[–—-]\s+', ' x ', title)
            try:
                month_num = MONTHS.index(month.get_text(strip=True).lower()) + 1
                hh, mm = map(int, hour.get_text(strip=True).split(':'))
                candidates = [datetime(y, month_num, int(day.text), hh, mm,
                    tzinfo=ZoneInfo('Europe/Lisbon')) for y in (now.year - 1, now.year, now.year + 1)]
                start = min(candidates, key=lambda dt: abs((dt - now).total_seconds()))
            except (ValueError, TypeError):
                continue
            lead = card.select_one('.schedule-lead')
            competition = lead.get_text(' ', strip=True) if lead else None
            if competition and 'UWCL' in competition:
                competition = 'UEFA Champions League Feminino'
            elif competition and 'EHF' in competition:
                competition = 'Andebol - ' + competition
            broadcaster = card.select_one('.schedule-external-url')
            label = broadcaster.get_text(' ', strip=True) if broadcaster else 'RTP Desporto'
            channel = 'RTP Desporto' if 'Desporto' in label else label
            key = (title, start, channel)
            if key in seen:
                continue
            seen.add(key)
            events.append(RawEvent(title=title, start_time=start.astimezone(timezone.utc),
                channel=channel, competition=competition,
                extra={'url': link['href'], 'source': 'rtp', 'feed_type': 'official'}))
        return events

    async def fetch_schedule(self, target_date=None):
        try:
            async with httpx.AsyncClient(timeout=25, follow_redirects=True) as client:
                response = await client.get(self.url)
                response.raise_for_status()
                return self.parse_schedule(response.text, target_date)
        except httpx.HTTPError as exc:
            logger.warning('RTP calendar unavailable: %s', exc)
            return []
