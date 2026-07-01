"""
ONDEBOLA — Mock scraper for development.

Returns realistic sample data so the frontend and API can be built
and tested without hitting real endpoints.
"""

from datetime import datetime, timedelta

from app.scrapers.base import BaseScraper, RawEvent


class MockScraper(BaseScraper):
    name = "mock"

    async def fetch_schedule(self, target_date: datetime | None = None) -> list[RawEvent]:
        base = target_date or datetime.now()
        today = base.replace(hour=0, minute=0, second=0, microsecond=0)
        tomorrow = today + timedelta(days=1)
        day_after = today + timedelta(days=2)

        return [
            # --- Today ---
            RawEvent(
                title="DIRETO - FC Porto x SL Benfica - Liga Portugal",
                start_time=today.replace(hour=20, minute=30),
                channel="SPORT TV1",
                competition="Liga Portugal Betclic",
            ),
            RawEvent(
                title="Futebol: Sporting x SC Braga (Direto)",
                start_time=today.replace(hour=18, minute=0),
                channel="SPORT TV2",
                competition="Liga Portugal Betclic",
                extra={
                    "description": "Estádio: Estádio Municipal de Braga. Jogo da jornada."
                }
            ),
            RawEvent(
                title="Futebol: Sporting x SC Braga (Em Direto)",
                start_time=today.replace(hour=18, minute=0),
                channel="RTP1",
                competition="Liga Portugal Betclic",
            ),
            RawEvent(
                title="Futebol: Portugal x Rd Do Congo - Mundial 2026 (Direto)",
                start_time=today.replace(hour=16, minute=0),
                channel="RTP1",
                competition="FIFA World Cup 2026",
            ),
            RawEvent(
                title="Futebol: Portugal x Rd Do Congo - Direto",
                start_time=today.replace(hour=16, minute=0),
                channel="SPORT TV1",
                competition="FIFA World Cup 2026",
            ),
            RawEvent(
                title="DIRETO - Portugal x Argentina - Jogo Amigável",
                start_time=today.replace(hour=21, minute=0),
                channel="RTP1",
                competition="Jogos Amigáveis",
            ),
            RawEvent(
                title="Futebol: Liverpool x Chelsea - Premier League (Direto)",
                start_time=today.replace(hour=17, minute=30),
                channel="DAZN",
                competition="Premier League",
            ),
            RawEvent(
                title="DIRETO - Boavista x Gil Vicente",
                start_time=today.replace(hour=15, minute=30),
                channel="SPORT TV3",
                competition="Liga Portugal Betclic",
            ),

            # --- Studio shows (should be FILTERED OUT) ---
            RawEvent(
                title="ESTÚDIO SPORT TV - Análise dos jogos da jornada",
                start_time=today.replace(hour=23, minute=0),
                channel="SPORT TV1",
            ),
            RawEvent(
                title="ANTEVISÃO - Porto x Benfica",
                start_time=today.replace(hour=19, minute=30),
                channel="SPORT TV1",
            ),
            RawEvent(
                title="PRÉ-JOGO Liga Portugal",
                start_time=today.replace(hour=17, minute=45),
                channel="SPORT TV2",
            ),
            RawEvent(
                title="RESCALDO - Sporting x Braga",
                start_time=today.replace(hour=20, minute=0),
                channel="SPORT TV2",
            ),
            RawEvent(
                title="MAGAZINE DESPORTIVO",
                start_time=today.replace(hour=14, minute=0),
                channel="SPORT TV1",
            ),

            # --- Tomorrow ---
            RawEvent(
                title="Futebol: Real Madrid x Barcelona - La Liga (Direto)",
                start_time=tomorrow.replace(hour=21, minute=0),
                channel="DAZN",
                competition="La Liga",
            ),
            RawEvent(
                title="DIRETO - Vitória de Guimarães x Moreirense",
                start_time=tomorrow.replace(hour=18, minute=0),
                channel="SPORT TV2",
                competition="Liga Portugal Betclic",
            ),
            RawEvent(
                title="Futebol: Bayern München x Dortmund (Direto)",
                start_time=tomorrow.replace(hour=20, minute=30),
                channel="DAZN",
                competition="Bundesliga",
            ),
            RawEvent(
                title="DIRETO - Famalicão x Casa Pia",
                start_time=tomorrow.replace(hour=15, minute=30),
                channel="SPORT TV5",
                competition="Liga Portugal Betclic",
            ),

            # --- Day after tomorrow ---
            RawEvent(
                title="Futebol: PSG x Marseille - Ligue 1 (Direto)",
                start_time=day_after.replace(hour=21, minute=0),
                channel="DAZN",
                competition="Ligue 1",
            ),
            RawEvent(
                title="DIRETO - Juventus x AC Milan - Serie A",
                start_time=day_after.replace(hour=20, minute=45),
                channel="SPORT TV4",
                competition="Serie A",
            ),
            RawEvent(
                title="Futebol: Manchester United x Arsenal - FA Cup (Em Direto)",
                start_time=day_after.replace(hour=17, minute=0),
                channel="SPORT TV1",
                competition="FA Cup",
            ),
        ]
