"""Offline tests for the official UEFA and DAZN sources, on saved real responses."""
import asyncio
import json
import unittest
from datetime import date, datetime
from pathlib import Path
from unittest.mock import patch

from app.models import MATCHES, Match
from app.normalizer import upsert_match
from app.scrapers import uefa
from app.scrapers.dazn import parse_epg

DATA = Path(__file__).resolve().parent / 'test_data'


def load(name):
    return json.loads((DATA / name).read_text(encoding='utf-8'))


def zerozero(home, away, when, competition, squad=None, fid='1'):
    return Match(home, away, when, ['DAZN 1'], competition=competition, squad=squad, kickoff_verified=True,
        classification_verified=True, kickoff_source_url=f'https://www.zerozero.pt/jogo/x/{fid}')


class UEFATests(unittest.TestCase):
    def official(self):
        fixtures = uefa.parse_matches(load('uefa_ucl_2026-11-03.json')) + uefa.parse_matches(load('uefa_uyl_2026-11-03.json'))
        window = {'from': date(2026, 11, 2), 'to': date(2026, 12, 3)}
        return {cid: {**window, 'fixtures': [f for f in fixtures if f['competition_id'] == cid]} for cid in (uefa.UCL, uefa.UYL)}

    def test_sample_parses_competition_age_and_names(self):
        fixtures = uefa.parse_matches(load('uefa_uyl_2026-11-03.json'))
        youth = next(f for f in fixtures if f['id'] == '2049865')
        self.assertEqual((youth['competition_id'], youth['squad']), (uefa.UYL, 'Sub-19'))
        self.assertEqual(youth['kickoff'], datetime(2026, 11, 3, 12))
        self.assertIn('FC Shakhtar Donetsk', youth['home'])
        self.assertTrue(all(f['squad'] is None for f in uefa.parse_matches(load('uefa_ucl_2026-11-03.json'))))

    def test_cross_check_corrects_kickoff_and_age_and_withholds_unknown_fixtures(self):
        senior = zerozero('Shakhtar Donetsk', 'Sporting', datetime(2026, 11, 3, 18, 0), 'UEFA Champions League', fid='2')
        youth = zerozero('Shakhtar Donetsk', 'Sporting', datetime(2026, 11, 3, 12), 'UEFA Youth League', fid='3')
        porto = zerozero('FC Porto', 'Napoli', datetime(2026, 11, 4, 20), 'UEFA Champions League', fid='4')
        psg = zerozero('Villarreal CF', 'Psg', datetime(2026, 11, 3, 20), 'UEFA Champions League', fid='5')
        phantom = zerozero('Benfica', 'Ajax', datetime(2026, 11, 3, 20), 'UEFA Champions League', fid='6')
        league = zerozero('Benfica', 'Ajax', datetime(2026, 11, 3, 20), 'Liga Portugal', fid='7')
        claims = []
        stats = uefa.cross_check([senior, youth, porto, psg, phantom, league], self.official(), claims)
        self.assertEqual(senior.kickoff_time, datetime(2026, 11, 3, 17, 45))  # UEFA wins on kickoff.
        self.assertTrue(any(c['status'] == 'kickoff_corrected' and c['fixture_id'] == senior.id for c in claims))
        self.assertEqual(youth.squad, 'Sub-19')
        self.assertTrue(youth.kickoff_verified and porto.kickoff_verified and psg.kickoff_verified)
        self.assertFalse(phantom.kickoff_verified)  # UEFA does not list it.
        self.assertTrue(league.kickoff_verified)  # Not a UEFA competition.
        self.assertEqual((stats['kickoff_corrected'], stats['withheld']), (1, 1))

    def test_unreachable_competition_changes_nothing(self):
        match = zerozero('Benfica', 'Ajax', datetime(2026, 11, 3, 20), 'UEFA Champions League')
        uefa.cross_check([match], {}, [])
        self.assertTrue(match.kickoff_verified)


class DAZNTests(unittest.TestCase):
    def setUp(self):
        MATCHES.clear()

    def test_guide_has_no_channel_number_and_skips_replays(self):
        sample = load('dazn_epg_pt_sample.json')
        self.assertTrue(all(not t['IsLinear'] and t['LinearProvider'] is None for t in sample['Tiles']))
        events = parse_epg(sample, 'https://epg.example/pt')
        titles = [e.title for e in events]
        self.assertNotIn('Shakhtar x Sporting CP (Direto)', titles)  # Published after kick-off: replay.
        self.assertIn('Atl. Madrid x Bayern (Direto)', titles)
        self.assertEqual(titles.count('Atl. Madrid x Bayern (Direto)'), 2)  # U19 token moved to the squad hint.
        self.assertTrue(all(e.channel == 'DAZN' for e in events))
        self.assertFalse(any('Premier Pub' in (e.competition or '') for e in events))  # No contestants.

    def test_youth_listing_attaches_only_to_the_youth_fixture(self):
        from app.filtering import should_include
        from app.kickoff import detect_squad
        from app.normalizer import detect_sport_and_gender
        youth_event = next(e for e in parse_epg(load('dazn_epg_pt_sample.json'), 'https://epg.example/pt')
                           if 'U19' in e.extra['squad_hint'])
        self.assertTrue(should_include(youth_event.title, youth_event.competition, youth_event.extra))
        MATCHES['zz:1'] = zerozero('Atlético Madrid', 'Bayern München', datetime(2026, 11, 3, 15), 'UEFA Youth League', 'Sub-19', '1')
        MATCHES['zz:2'] = zerozero('Atlético Madrid', 'Bayern München', datetime(2026, 11, 3, 15, 30), 'UEFA Champions League', None, '2')
        sport, gender = detect_sport_and_gender(youth_event.title, youth_event.competition)
        squad = detect_squad(youth_event.title, youth_event.competition, youth_event.extra['squad_hint'])
        with patch('app.normalizer.enrich_match_from_api'):
            match = asyncio.run(upsert_match(None, 'Atl. Madrid', 'Bayern', youth_event.start_time, 'DAZN',
                source='dazn', sport=sport, gender=gender, squad=squad, extra=youth_event.extra))
        self.assertIs(match, MATCHES['zz:1'])
        self.assertIn('DAZN Online', MATCHES['zz:1'].channels)
        self.assertNotIn('DAZN Online', MATCHES['zz:2'].channels)


if __name__ == '__main__':
    unittest.main()
