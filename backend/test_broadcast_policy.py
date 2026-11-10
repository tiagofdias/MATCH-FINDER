import unittest
from datetime import datetime
from app.models import Match
from app.broadcast_policy import review_claims


class BroadcastPolicyTests(unittest.TestCase):
    def fixture(self, home='Shakhtar', away='Sporting'):
        return Match(home, away, datetime(2026, 11, 3, 17, 45), [], kickoff_verified=True,
            classification_verified=True, kickoff_source_url='https://example.test/fixture')

    def test_epg_cannot_add_an_uncorroborated_channel(self):
        match = self.fixture()
        claims = [dict(fixture_id=match.id, source=source, channel=channel, status='accepted')
                  for source, channel in [('zerozero','SPORT TV5'), ('xmltv','Sporting TV'), ('xmltv','SPORT TV 5'), ('rtp_youtube','RTP Desporto')]]
        result = review_claims([match], claims)
        self.assertEqual(result[match.id], {'SPORT TV 5','RTP Desporto'})
        self.assertEqual(claims[1]['status'], 'uncorroborated_broadcast')

    def test_conflicting_linear_broadcasts_are_both_withheld(self):
        first, second = self.fixture(), self.fixture('Benfica','Alverca')
        claims = [dict(fixture_id=match.id, source='zerozero', channel='SPORT TV 5', status='accepted') for match in (first,second)]
        self.assertFalse(review_claims([first,second], claims))
        self.assertTrue(all(claim['status']=='conflicting_channel_schedule' for claim in claims))

    def claim(self, match, source, channel, status='accepted'):
        return dict(fixture_id=match.id, source=source, channel=channel, status=status,
                    broadcast_start='2026-11-03T17:45:00+00:00')

    def test_broadcaster_guide_overrides_conflicting_zerozero_channel(self):
        match = self.fixture()
        claims = [self.claim(match, 'zerozero', 'RTP 1'), self.claim(match, 'rtp', 'RTP 2')]
        self.assertEqual(review_claims([match], claims)[match.id], {'RTP 2'})
        self.assertEqual(claims[0]['status'], 'superseded_by_broadcaster')
        self.assertEqual(claims[1]['verification'], 'official_broadcaster')

    def test_dazn_guide_confirms_the_family_and_zerozero_keeps_the_number(self):
        match, other = self.fixture(), self.fixture('Galatasaray', 'Stuttgart')
        claims = [self.claim(match, 'zerozero', 'DAZN 1'), self.claim(match, 'dazn', 'DAZN'),
                  self.claim(other, 'dazn', 'DAZN')]
        result = review_claims([match, other], claims)
        self.assertEqual(result[match.id], {'DAZN 1'})
        self.assertEqual(claims[0]['verification'], 'confirmed')
        self.assertEqual(claims[1]['status'], 'corroborates_listing')
        self.assertEqual(result[other.id], {'DAZN Online'})  # Only DAZN's own guide lists it.

    def test_single_source_vs_guide_outage(self):
        listed, unlisted = self.fixture(), self.fixture('Benfica', 'Alverca')
        claims = [self.claim(listed, 'dazn', 'DAZN'), self.claim(unlisted, 'zerozero', 'DAZN 2')]
        review_claims([listed, unlisted], claims)
        self.assertEqual(claims[1]['verification'], 'single_source')  # Guide ran that day, did not list it.
        outage = [self.claim(unlisted, 'zerozero', 'DAZN 2')]
        self.assertEqual(review_claims([unlisted], outage)[unlisted.id], {'DAZN 2'})
        self.assertEqual(outage[0]['verification'], 'fixture_listing')  # No guide: today's rule.

    def test_channel_collision_keeps_the_guide_confirmed_fixture(self):
        confirmed, other = self.fixture(), self.fixture('Benfica', 'Alverca')
        claims = [self.claim(confirmed, 'zerozero', 'DAZN 1'), self.claim(confirmed, 'dazn', 'DAZN'),
                  self.claim(other, 'zerozero', 'DAZN 1')]
        result = review_claims([confirmed, other], claims)
        self.assertEqual(result[confirmed.id], {'DAZN 1'})
        self.assertNotIn(other.id, result)
        self.assertEqual(claims[2]['status'], 'conflicting_channel_schedule')
