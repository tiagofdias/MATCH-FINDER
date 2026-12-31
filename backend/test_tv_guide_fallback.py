"""Offline tests for the TV guide fallback, on programme titles from the real MEO and NOS guides."""
import asyncio
import json
import sys
import tempfile
import unittest
from datetime import datetime, timezone
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parent))
import scrape_and_export
from app import tv_guide_fallback as guide
from app.scrapers.base import RawEvent
from app.scrapers.xmltv import CHANNEL_MAPPING
from app.scrapers.youtube import RTPYouTubeScraper, YouTubeScraper
from test_export_invariants import find_violations

NOW = datetime(2026, 12, 22, 16, tzinfo=timezone.utc)


def listing(title, channel='SPORT TV1', when=(22, 20, 33), description='', minutes=130):
    return RawEvent(title=title, start_time=datetime(2026, 12, *when), channel=channel, competition=None,
        extra={'channel': channel, 'source': 'xmltv', 'sub_title': '', 'description': description,
               'duration_minutes': minutes, 'source_url': 'https://example.test/guide'})


def stream(title, source='rtp_youtube', channel='RTP Desporto', when=(22, 20, 15), competition=None, url='https://www.youtube.com/watch?v=abc'):
    return RawEvent(title=title, start_time=datetime(2026, 12, *when, tzinfo=timezone.utc), channel=channel,
        competition=competition, extra={'url': url, 'source': source, 'is_live': True})


def build(*events, previous=(), streams=()):
    return guide.build_schedule(events, previous, now=NOW, streams=streams)


class GuideTests(unittest.TestCase):
    def test_live_game_is_exported_with_a_broadcast_time(self):
        rows, withheld = build(listing('Sporting x Estoril Praia - Primeira Liga (Direto)'))
        self.assertEqual(withheld, [])
        row, = rows
        self.assertEqual((row['home_team'], row['away_team'], row['sport'], row['gender'], row['channels'], row['competition']),
                         ('Sporting', 'Estoril Praia', 'Futebol', 'Masculino', ['SPORT TV 1'], 'Liga Portugal'))
        self.assertEqual(row['kickoff_time'], '2026-12-22T20:33:00+00:00')
        self.assertEqual((row['time_basis'], row['kickoff_verified'], row['kickoff_source_url']), ('broadcast', False, None))

    def test_replays_previews_and_past_games_are_left_out(self):
        rows, _ = build(
            listing('Sporting x Estoril Praia - Primeira Liga'),
            listing('Antevisão: Sporting x Estoril Praia - Primeira Liga (Direto)'),
            listing('Missa', 'TVI', (27, 10, 0), 'Transmissão da Eucaristia Dominical, em direto.'),
            listing('Charlotte Hornets x Philadelphia 76ERS - NBA (Direto)', when=(21, 23, 59)))
        self.assertEqual(rows, [])

    def test_shows_around_the_game_are_not_the_game(self):
        # Benfica TV, 29 Dec 2026: these three rows emptied the site for a day.
        title = 'Benfica x Sporting CP - Primeira Liga (Direto)'
        rows, _ = build(listing(f'Especial: {title}', 'Benfica TV', (29, 17, 34)), listing(title, 'Benfica TV', (29, 20, 25)),
                        listing(f'Especial: {title}', 'Benfica TV', (29, 23, 0)))
        self.assertEqual([r['kickoff_time'] for r in rows], ['2026-12-29T20:25:00+00:00'])
        labelled, _ = build(listing('Basquetebol: Veneza x Roma - Eurocup (Direto)'), listing('Futebol Fem.: Benfica x Braga - Liga BPI (Direto)', 'Benfica TV'))
        self.assertEqual({(r['home_team'], r['sport'], r['gender']) for r in labelled},
                         {('Veneza', 'Basquetebol', 'Masculino'), ('Benfica', 'Futebol', 'Feminino')})

    def test_the_warm_up_is_not_the_game(self):
        # 2 Jan 2027: Sport TV+ (free) had only the warm-up, and the site said it had the game.
        game = 'Sporting x Santa Clara - Primeira Liga'
        warm_up = f'{game} O Aquecimento (Direto)'
        rows, _ = build(listing(warm_up, 'SPORT TV1', (28, 20, 0), minutes=20), listing(warm_up, 'SPORT TV+', (28, 20, 0), minutes=20),
                        listing(f'{game} (Direto)', 'SPORT TV1', (28, 20, 20)), listing(f'Jogo Grande: {game}', 'SPORT TV+', (28, 20, 20)))
        self.assertEqual([(r['kickoff_time'], r['channels'], r['competition']) for r in rows],
                         [('2026-12-28T20:20:00+00:00', ['SPORT TV 1'], 'Liga Portugal')])

    def test_repeat_marked_live_is_dropped_but_the_next_meeting_stays(self):
        title = 'Benfica x Sporting CP - Primeira Liga (Direto)'
        rows, _ = build(listing(title, when=(30, 2, 0)), listing(title, when=(29, 20, 25)), listing(title, when=(31, 20, 25)))
        self.assertEqual([r['kickoff_time'][:13] for r in rows], ['2026-12-29T20', '2026-12-31T20'])

    def test_two_operators_describe_one_game_once(self):
        rows, _ = build(
            listing('Inter x Lazio - Supertaça de Itália (Direto)', 'SPORT TV3', (22, 19, 50)),
            listing('Supercoppa Italiana - Inter Milão x Lazio (Direto)', 'SPORT TV3', (22, 19, 50)),
            listing('AFS x FC Porto B - Segunda Liga (Direto)', 'SPORT TV2', (27, 13, 50)),
            listing('AFS x FC Porto B - Segunda Liga (Direto)', 'SPORT TV+', (27, 13, 50)))
        self.assertEqual([(r['home_team'], r['channels']) for r in rows],
                         [('Internazionale', ['SPORT TV 3']), ('Afs', ['SPORT TV 2', 'SPORT TV+'])])
        self.assertEqual(find_violations({'groups': [{'matches': rows}]}), [])

    def test_category_is_stated_or_withheld_never_guessed(self):
        self.assertEqual(guide.categorise('Basquetebol: Veneza x Roma - Eurocup (Direto)'), ('Basquetebol', 'Masculino'))
        self.assertEqual(guide.categorise('Benfica x Sporting - Liga BPI (Direto)'), ('Futebol', 'Feminino'))
        self.assertEqual(guide.categorise('Benfica x Lyon - UEFA Champions League Feminina'), ('Futebol', 'Feminino'))
        self.assertEqual(guide.categorise('Florida x Tampa - NHL'), ('Hóquei no Gelo', 'Masculino'))
        rows, withheld = build(listing('Benfica x CS São João - Camp. Nacional Futsal (Direto)', 'Canal 11'))
        self.assertEqual((rows, withheld), ([], ['Camp. Nacional Futsal']))

    def test_id_is_stable_when_the_guide_moves_the_start(self):
        title = 'Sporting x Estoril Praia - Primeira Liga (Direto)'
        (first,), (second,) = build(listing(title))[0], build(listing(title, when=(22, 20, 40)))[0]
        self.assertEqual(first['id'], second['id'])

    def test_verified_game_keeps_its_kickoff_and_gains_the_guide_channel(self):
        verified = dict(home_team='Sporting', away_team='Estoril Praia', kickoff_time='2026-12-22T20:45:00+00:00',
            kickoff_verified=True, classification_verified=True, sport='Futebol', gender='Masculino', squad=None,
            kickoff_source_url='https://www.zerozero.pt/jogo/2026-12-22-sporting-estoril/1', channels=['SPORT TV 2'])
        old = {**verified, 'kickoff_time': '2026-12-09T20:45:00+00:00'}
        guessed = {**verified, 'home_team': 'Benfica', 'kickoff_verified': False, 'time_basis': 'broadcast'}
        row, = build(listing('Sporting x Estoril Praia - Primeira Liga (Direto)'), previous=[old, guessed, verified])[0]
        self.assertEqual((row['kickoff_time'], row['channels']), ('2026-12-22T20:45:00+00:00', ['SPORT TV 2', 'SPORT TV 1']))

    def test_studio_special_around_a_game_is_not_the_game(self):
        special = 'Especial: Benfica x Sporting CP - Primeira Liga (Direto)'
        rows, _ = build(
            listing(special, 'Benfica TV', (28, 17, 34)),
            listing('Benfica x Sporting CP - Primeira Liga (Direto)', 'Benfica TV', (28, 20, 25)),
            listing(special, 'Benfica TV', (28, 23, 0)))
        self.assertEqual([r['kickoff_time'] for r in rows], ['2026-12-28T20:25:00+00:00'])

    def test_a_game_listed_twice_in_a_day_does_not_break_the_export_rules(self):
        title = 'Benfica x Sporting CP - Primeira Liga (Direto)'
        rows, _ = build(listing(title, 'Benfica TV', (28, 23, 0)), listing(title, 'Benfica TV', (28, 20, 25)))
        self.assertEqual([r['kickoff_time'] for r in rows], ['2026-12-28T20:25:00+00:00'])
        self.assertEqual(find_violations({'groups': [{'matches': rows}]}), [])

    def test_youtube_stream_joins_the_guide_game_with_its_link(self):
        rows, withheld = build(listing('Sporting x Estoril Praia - Primeira Liga (Direto)'),
                               streams=[stream('Sporting x Estoril')])
        row, = rows
        self.assertEqual((row['channels'], withheld), (['SPORT TV 1', 'RTP Desporto'], []))
        self.assertEqual(row['broadcast_urls'], {'RTP Desporto': 'https://www.youtube.com/watch?v=abc'})
        self.assertEqual(row['stream_url'], 'https://www.youtube.com/watch?v=abc')
        self.assertEqual(row['kickoff_time'], '2026-12-22T20:33:00+00:00')

    def test_youtube_only_game_uses_the_category_from_the_rtp_calendar(self):
        calendar = stream('Benfica x Lyon', 'rtp', competition='UEFA Champions League Feminino', url='https://www.rtp.pt/play/1')
        row, = build(streams=[stream('Benfica vs Lyon'), calendar])[0]
        self.assertEqual((row['sport'], row['gender'], row['channels'], row['time_basis'], row['kickoff_verified']),
                         ('Futebol', 'Feminino', ['RTP Desporto'], 'broadcast', False))
        self.assertEqual(row['broadcast_urls'], {'RTP Desporto': 'https://www.youtube.com/watch?v=abc'})

    def test_rtp_calendar_games_pass_the_live_filter(self):
        from app.filtering import should_include
        from app.scrapers.rtp import RTPScraper
        html = """<h2 class="schedule-month-name">Dezembro</h2><div class="schedule">
            <span class="schedule-day">22</span><span class="schedule-start-hour">20:15</span>
            <h3 class="schedule-title">Benfica vs Lyon</h3><p class="schedule-lead">UWCL</p>
            <a href="https://www.rtp.pt/play/1">RTP Desporto</a></div>"""
        event, = RTPScraper().parse_schedule(html, NOW)
        self.assertTrue(should_include(event.title, event.competition, event.extra))

    def test_stream_of_unknown_category_is_withheld_and_named(self):
        self.assertEqual(build(streams=[stream('Benfica x Lyon')]), ([], ['Benfica x Lyon']))

    def test_stream_that_fits_two_games_is_withheld(self):
        rows, withheld = build(
            listing('Basquetebol: Benfica x Porto - Liga Betclic (Direto)', 'Benfica TV'),
            listing('Benfica x Porto - Primeira Liga (Direto)'), streams=[stream('Benfica x Porto')])
        self.assertEqual([r['broadcast_urls'] for r in rows], [{}, {}])
        self.assertEqual(withheld, ['Benfica x Porto'])

    def test_real_youtube_titles_are_read(self):
        def read(scraper, title):
            event = scraper._make_event(title, '2026-12-22T20:15:00Z', 'https://www.youtube.com/watch?v=abc')
            return event and guide.read_teams(event)
        rtp, livemode = RTPYouTubeScraper(), YouTubeScraper()
        self.assertEqual(read(rtp, 'SL Benfica x CD Tondela ⚽️ Taça de Portugal | 5.ª eliminatória'), ('Benfica', 'CD Tondela'))
        self.assertEqual(read(rtp, '🔴 EM DIRETO: França 🇫🇷 x Alemanha 🇩🇪 🤾🏽\u200d♀️ EHF Campeonato Europeu Feminino 2026 | Final'), ('França', 'Alemanha'))
        self.assertEqual(read(livemode, 'EM DIRETO 🔴 OS CAMPEÕES JOGAM NA LIVEMODETV | FULHAM X ARSENAL| Premier League 2026/2027'), ('Fulham', 'Arsenal'))
        self.assertIsNone(read(rtp, 'Golo do Benfica frente ao Tondela: Pavlidis a bisar (3-1) | Taça de Portugal'))

    def test_youtube_title_supplies_the_category_and_competition(self):
        event = RTPYouTubeScraper()._make_event('SL Benfica x CD Tondela ⚽️ Taça de Portugal | 5.ª eliminatória',
            '2026-12-22T20:15:00Z', 'https://www.youtube.com/watch?v=abc')
        row, = build(streams=[event])[0]
        self.assertEqual((row['sport'], row['gender'], row['competition']), ('Futebol', 'Masculino', 'Taça de Portugal'))

    def test_livemode_slogan_joins_the_game_and_never_names_a_team(self):
        event = YouTubeScraper()._make_event('EM DIRETO 🔴 BOXING DAY HULL CITY X LIVERPOOL | PREMIER LEAGUE 2026/2027',
            '2026-12-22T20:15:00Z', 'https://www.youtube.com/watch?v=abc')
        row, = build(listing('Hull City x Liverpool - Premier League (Direto)', 'DAZN 1'), streams=[event])[0]
        self.assertEqual((row['home_team'], row['channels']), ('Hull City', ['DAZN 1', 'LivemodeTV']))
        self.assertEqual(build(streams=[event])[0], [])

    def test_stream_that_opens_hours_early_with_a_pre_show_joins_its_game(self):
        game = listing('Arsenal x Ipswich Town - Premier League (Direto)', 'DAZN 1', (22, 20, 50))
        for source, channel in (('youtube', 'LivemodeTV'), ('rtp_youtube', 'RTP Desporto')):
            early = stream('ARSENAL X IPSWICH TOWN | Premier League 2026/27', source, channel, (22, 17, 30))
            rows, withheld = build(game, streams=[early])
            self.assertEqual(([r['channels'] for r in rows], withheld), ([['DAZN 1', channel]], []))
            self.assertEqual(rows[0]['kickoff_time'], '2026-12-22T20:50:00+00:00')

    def test_stream_long_after_a_game_does_not_join_it(self):
        late = stream('ARSENAL X IPSWICH TOWN | Premier League 2026/27', 'youtube', 'LivemodeTV', (22, 23, 30))
        row, = build(listing('Arsenal x Ipswich Town - Premier League (Direto)', 'DAZN 1', (22, 20, 50)), streams=[late])[0]
        self.assertEqual(row['channels'], ['DAZN 1'])

    def test_every_skipped_stream_is_logged_with_its_start(self):
        with self.assertLogs('app.tv_guide_fallback', 'INFO') as logs:
            build(streams=[stream('Benfica x Lyon'), stream('Benfica x Porto', when=(1, 20, 0))])
        text = '\n'.join(logs.output)
        self.assertIn('Benfica x Lyon, starts 2026-12-22T20:15:00+00:00: no single game fits', text)
        self.assertIn('Benfica x Porto, starts 2026-12-01T20:00:00+00:00: outside the dates shown', text)

    def test_calendar_game_never_shares_a_tv_channel_slot(self):
        rows, withheld = build(listing('Sporting x Estoril Praia - Primeira Liga (Direto)', 'RTP1'),
            streams=[stream('Benfica x Lyon', 'rtp', 'RTP 1', competition='UEFA Champions League Feminino', when=(22, 20, 35))])
        self.assertEqual(([r['home_team'] for r in rows], withheld), (['Sporting'], ['Benfica x Lyon']))

    def test_womens_stream_does_not_join_the_mens_game(self):
        rows, _ = build(listing('Benfica x Porto - Primeira Liga (Direto)'),
                        streams=[stream('Futebol Feminino: Benfica x Porto')])
        self.assertEqual(sorted((r['gender'], tuple(r['channels'])) for r in rows),
                         [('Feminino', ('RTP Desporto',)), ('Masculino', ('SPORT TV 1',))])

    def test_portuguese_dazn_ids_of_the_meo_feed_are_mapped(self):
        self.assertEqual(CHANNEL_MAPPING['DAZN1.uk'], 'DAZN 1')


class ExportTests(unittest.TestCase):
    def test_streams_read_by_the_refresh_are_handed_to_the_guide(self):
        from app import scheduler
        event = stream('Benfica x Lyon')
        async def found(self):
            return [event] if self.name == 'rtp_youtube' else []
        names = ('xmltv.XMLTVScraper', 'youtube.YouTubeScraper', 'rtp.RTPScraper', 'zerozero.ZeroZeroScraper', 'dazn.DAZNScraper')
        patches = [patch(f'app.scrapers.{name}.fetch_schedule', found) for name in names]
        for p in patches:
            p.start()
            self.addCleanup(p.stop)
        asyncio.run(scheduler._run_scrape_cycle())
        self.assertEqual(scheduler.LAST_STREAMS, [event])

    def test_one_bad_row_does_not_block_the_others(self):
        rows, _ = build(listing('Sporting x Estoril Praia - Primeira Liga (Direto)'), listing('Inter x Lazio - Serie A (Direto)', 'SPORT TV3'))
        kept, dropped = scrape_and_export.drop_violations([*rows, dict(rows[0], id=1)])
        self.assertEqual((kept, dropped), (rows, ['Sporting x Estoril Praia']))
        self.assertEqual(find_violations({'groups': [{'matches': kept}]}), [])

    def test_export_uses_the_guide_when_zerozero_gives_nothing(self):
        async def no_scrape():
            return {'status': 'retained_previous'}

        async def from_guide(previous=(), streams=()):
            soon = datetime.now(timezone.utc).replace(microsecond=0)
            event = listing('Sporting x Estoril Praia - Primeira Liga (Direto)')
            event.start_time = soon
            return guide.build_schedule([event], ())

        async def no_offers(rows, previous=(), listings=()):
            return rows
        with tempfile.TemporaryDirectory() as folder:
            fake = Path(folder, 'backend', 'scrape_and_export.py')
            fake.parent.mkdir()
            with patch.object(scrape_and_export, '__file__', str(fake)), \
                 patch.object(scrape_and_export, '_run_scrape_cycle', no_scrape), \
                 patch.object(scrape_and_export, 'MATCHES', {}), \
                 patch.object(guide, 'fetch_schedule', from_guide), \
                 patch('app.free_offers.with_free_offers', no_offers), \
                 patch.object(sys, 'argv', ['x', '--pending-only']), patch.dict('os.environ', {'GITHUB_STEP_SUMMARY': ''}):
                asyncio.run(scrape_and_export.main())
            data = json.loads(Path(folder, 'frontend/public/matches.json.pending').read_text(encoding='utf-8'))
        self.assertEqual(data['total'], 1)
        self.assertEqual(data['groups'][0]['matches'][0]['time_basis'], 'broadcast')


if __name__ == '__main__':
    unittest.main()
