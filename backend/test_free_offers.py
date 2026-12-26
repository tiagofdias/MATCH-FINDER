import asyncio
import unittest
from datetime import datetime, timezone
from unittest.mock import patch

from app import free_offers
from app.free_offers import APP_CHANNEL, confirmed_offers, guide_offers, mark_free, news_offers, read_offer, with_free_offers, without_offers
from app.scrapers.dazn import parse_epg
from find_dazn_offers import new_offers
from free_news_alert import stories_to_check
from test_official_kickoffs import event, football, row

NOW = datetime(2026, 12, 25, 12, tzinfo=timezone.utc)
URL = 'https://www.record.pt/jogos-gratis/1'
STORY = {'title': 'DAZN vai transmitir jogos da Premier League de forma gratuita', 'link': URL,
         'paragraphs': ['A DAZN abre duas jornadas.', 'Basta ter uma conta gratuita na app ou no site, sem necessidade de subscrição.'],
         'schedule': ['Sábado, 26 de dezembro (Boxing Day)', '12h30: Aston Villa x Leeds United', '15h00: Fulham x Brighton',
                      'Sexta-feira, 1 de janeiro', "20h15 - Newcastle x Nott'm Forest"]}


def game(home='Aston Villa', away='Leeds United', start='2026-12-26T12:20:00+00:00', channel='DAZN 1', **extra):
    return row(home, away, start, channel, **{'competition': 'Premier League', **extra})


class FreeOfferTests(unittest.TestCase):
    def test_a_story_with_a_schedule_gives_its_games_in_lisbon_time(self):
        offer = read_offer(STORY, NOW)
        self.assertEqual([(g['start'].isoformat(), g['home'], g['away']) for g in offer['games']], [
            ('2026-12-26T12:30:00+00:00', 'Aston Villa', 'Leeds United'), ('2026-12-26T15:00:00+00:00', 'Fulham', 'Brighton'),
            ('2027-01-01T20:15:00+00:00', 'Newcastle', "Nott'm Forest")])
        summer = read_offer({**STORY, 'schedule': ['15 de agosto', *STORY['schedule'][1:]]}, datetime(2026, 8, 10, tzinfo=timezone.utc))
        self.assertEqual(summer['games'][0]['start'].isoformat(), '2026-08-15T11:30:00+00:00')

    def test_a_story_about_one_game_frees_only_that_game(self):
        story = {**STORY, 'title': 'Vê grátis o Hull x Liverpool! Data, hora e como ver'}
        self.assertEqual([(g['start'], g['home'], g['away']) for g in read_offer(story, NOW)['games']], [(None, 'Hull', 'Liverpool')])
        rows = [game('Hull City', 'Liverpool'), game(channel='DAZN 2'), game('Hull City', 'Liverpool', '2027-04-10T12:20:00+00:00')]
        self.assertEqual(mark_free(rows, [read_offer(story, NOW)], NOW), [])
        self.assertEqual([bool(r.get('free_channels')) for r in rows], [True, False, False])

    def test_stories_that_do_not_clearly_offer_games_are_ignored(self):
        for change in ({'paragraphs': ['A DAZN abre duas jornadas a novos subscritores.']}, {'title': 'DAZN com resumos grátis'},
                       {'title': 'Futebol feminino: jogos grátis na DAZN'}, {'schedule': []},
                       {'title': 'Sport TV com jogos grátis', 'paragraphs': ['Basta uma conta gratuita.']}):
            with self.subTest(change):
                self.assertIsNone(read_offer({**STORY, **change}, NOW))

    def test_the_offer_is_an_extra_channel_and_the_tv_channel_stays_paid(self):
        rows = [game(), game(channel='SPORT TV 1', home='Fulham', away='Brighton', start='2026-12-26T14:50:00+00:00')]
        missing = mark_free(rows, [read_offer(STORY, NOW)], NOW)
        self.assertEqual(rows[0]['channels'], ['DAZN 1', APP_CHANNEL])
        self.assertEqual(rows[0]['free_channels'], {APP_CHANNEL: {'account': True, 'source_url': URL}})
        self.assertNotIn('free_channels', rows[1])  # The guide has it on another broadcaster.
        self.assertEqual([(m['home_team'], m['channels'], m['competition']) for m in missing], [('Newcastle', [APP_CHANNEL], 'Premier League')])

    def test_a_free_game_the_guide_lacks_needs_an_official_fixture(self):
        def run(*events, rows=()):
            async def kickoffs(rows):
                return football(*events)
            offer = {**confirmed_offers()[0], 'games': [{'start': datetime(2026, 12, 30, 19, 30, tzinfo=timezone.utc),
                                                         'home': 'Coventry City', 'away': 'Brentford'}]}
            with patch('app.official_kickoffs.fetch_kickoffs', kickoffs), patch.object(free_offers, 'news_offers', lambda *_: []), \
                    patch.object(free_offers, 'confirmed_offers', lambda: [offer]), patch.object(free_offers, 'datetime', wraps=datetime) as clock:
                clock.now.return_value = NOW
                return asyncio.run(with_free_offers(rows))
        self.assertEqual(run(), [])
        [known] = run(event('Coventry City', 'Brentford', '2026-12-30T19:30Z'), rows=[game(
            'Sky Blues', 'The Bees', '2026-12-30T19:30:00+00:00', kickoff_source_url='https://www.espn.com/game/1')])
        self.assertEqual((known['home_team'], known['channels']), ('Sky Blues', ['DAZN 1', APP_CHANNEL]))
        [added] = run(event('Coventry City', 'Brentford', '2026-12-30T19:30Z'))
        self.assertTrue(added['kickoff_verified'] and added['kickoff_source_url'] and added['channels'] == [APP_CHANNEL])

    def test_an_offer_outlives_its_story_until_someone_withdraws_it(self):
        before = game()
        mark_free([before], [read_offer(STORY, NOW)], NOW)
        self.assertEqual(without_offers(before)['channels'], ['DAZN 1'])
        self.assertNotIn('free_channels', without_offers(before))
        self.assertEqual([g['home'] for o in news_offers([], [before], NOW) for g in o['games']], ['Aston Villa'])
        with patch.object(free_offers, 'confirmed_offers', lambda: [{'source_url': URL, 'games': []}]):
            self.assertEqual(news_offers([STORY], [before], NOW), [])

    def test_the_dazn_guide_opens_only_games_without_a_plan(self):
        def tile(home, away, plans, competition='Premier League', **extra):
            return {'Type': 'UpComing', 'Title': f'{home} x {away}', 'Start': '2026-12-26T12:30:00Z', 'EntitlementIds': plans,
                    'Competition': {'Title': competition}, 'Sport': {'Title': 'Futebol'},
                    'Contestants': [{'Title': home}, {'Title': away}], **extra}
        paid = [tile(f'Clube {n}', 'Visitante', ['e_pt_bronze']) for n in 'ABC']
        tiles = [tile('Aston Villa', 'Leeds', []), *paid, tile('Ajax', 'PSV', [], 'Eredivisie')]
        [offer] = guide_offers(parse_epg({'Tiles': tiles}, 'https://epg'))
        self.assertEqual([(g['home'], g['away']) for g in offer['games']], [('Aston Villa', 'Leeds')])
        rows = [game()]
        mark_free(rows, [offer], NOW)
        self.assertIn(APP_CHANNEL, rows[0]['channels'])
        self.assertEqual(news_offers([], rows, NOW), [])  # The guide is read again on every refresh.
        found = new_offers(parse_epg({'Tiles': tiles}, 'https://epg'), [], NOW)
        self.assertEqual([(g['start'], g['home']) for g in found[0]['games']], [('2026-12-26T12:30', 'Aston Villa')])
        self.assertEqual(new_offers(parse_epg({'Tiles': tiles}, 'https://epg'), confirmed_offers(), NOW), [])
        unknown = [{k: v for k, v in t.items() if k != 'EntitlementIds'} for t in tiles]
        self.assertEqual(guide_offers(parse_epg({'Tiles': unknown}, 'https://epg')), [])

    def test_the_confirmed_christmas_offer_has_its_twenty_games(self):
        games = confirmed_offers()[0]['games']
        self.assertEqual((len(games), games[0]['start'].isoformat()), (20, '2026-12-26T12:30:00+00:00'))

    def test_news_about_other_broadcasters_is_reported_once_the_site_lacks_it(self):
        def story(title, *paragraphs):
            return {'title': title, 'link': 'https://x.pt/1', 'paragraphs': list(paragraphs)}
        offer = story('Sport TV abre sinal: dérbi em sinal aberto', 'Benfica e Sporting jogam no domingo.')
        self.assertEqual(stories_to_check([offer, story('Pavilhão cedido gratuitamente', 'Nada de TV.'), story('DAZN renova direitos', 'Mais jogos.')], []), [offer])
        self.assertEqual(stories_to_check([offer], [{'home_team': 'Benfica', 'away_team': 'Sporting', 'free_channels': {'SPORT TV 1': {}}}]), [])


if __name__ == '__main__':
    unittest.main()
