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
from test_export_invariants import find_violations

NOW = datetime(2026, 12, 22, 16, tzinfo=timezone.utc)


def listing(title, channel='SPORT TV1', when=(22, 20, 33), description='', minutes=130):
    return RawEvent(title=title, start_time=datetime(2026, 12, *when), channel=channel, competition=None,
        extra={'channel': channel, 'source': 'xmltv', 'sub_title': '', 'description': description,
               'duration_minutes': minutes, 'source_url': 'https://example.test/guide'})


def build(*events, previous=()):
    return guide.build_schedule(events, previous, now=NOW)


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

    def test_portuguese_dazn_ids_of_the_meo_feed_are_mapped(self):
        self.assertEqual(CHANNEL_MAPPING['DAZN1.uk'], 'DAZN 1')


class ExportTests(unittest.TestCase):
    def test_one_bad_row_does_not_block_the_others(self):
        rows, _ = build(listing('Sporting x Estoril Praia - Primeira Liga (Direto)'), listing('Inter x Lazio - Serie A (Direto)', 'SPORT TV3'))
        kept, dropped = scrape_and_export.drop_violations([*rows, dict(rows[0], id=1)])
        self.assertEqual((kept, dropped), (rows, ['Sporting x Estoril Praia']))
        self.assertEqual(find_violations({'groups': [{'matches': kept}]}), [])

    def test_export_uses_the_guide_when_zerozero_gives_nothing(self):
        async def no_scrape():
            return {'status': 'retained_previous'}

        async def from_guide(previous=()):
            soon = datetime.now(timezone.utc).replace(microsecond=0)
            event = listing('Sporting x Estoril Praia - Primeira Liga (Direto)')
            event.start_time = soon
            return guide.build_schedule([event], ())
        with tempfile.TemporaryDirectory() as folder:
            fake = Path(folder, 'backend', 'scrape_and_export.py')
            fake.parent.mkdir()
            with patch.object(scrape_and_export, '__file__', str(fake)), \
                 patch.object(scrape_and_export, '_run_scrape_cycle', no_scrape), \
                 patch.object(scrape_and_export, 'MATCHES', {}), \
                 patch.object(guide, 'fetch_schedule', from_guide), \
                 patch.object(sys, 'argv', ['x', '--pending-only']), patch.dict('os.environ', {'GITHUB_STEP_SUMMARY': ''}):
                asyncio.run(scrape_and_export.main())
            data = json.loads(Path(folder, 'frontend/public/matches.json.pending').read_text(encoding='utf-8'))
        self.assertEqual(data['total'], 1)
        self.assertEqual(data['groups'][0]['matches'][0]['time_basis'], 'broadcast')


if __name__ == '__main__':
    unittest.main()
