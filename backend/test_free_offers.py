import asyncio
import unittest
from datetime import datetime, timezone
from unittest.mock import patch

import httpx

from app import free_offers
from app.free_offers import APP_CHANNEL, confirmed_offers, fetch_offers, mark_free, offer_links, read_offer, with_free_offers, without_offers
from free_news_alert import stories_to_check
from test_official_kickoffs import event, football, row

NOW = datetime(2026, 12, 25, 12, tzinfo=timezone.utc)
URL = 'https://www.dazn.com/pt-PT/news/futebol/jornadas-gratis/abc'
STORY = '''<nav><a>Grátis</a></nav><main><h1>Duas jornadas com jogos grátis</h1>
<p>Para veres basta teres uma <b>conta gratuita</b> na DAZN.</p>
<h3>Sábado, 26 de dezembro</h3><ul><li><b>12h30:</b> Aston Villa x Leeds United</li><li>15h00: Fulham x Brighton</li></ul>
<h3>Sexta-feira, 1 de janeiro</h3><p>20h15 - Newcastle x Nott'm Forest</p></main>'''


def game(home='Aston Villa', away='Leeds United', start='2026-12-26T12:20:00+00:00', channel='DAZN 1', **extra):
    return row(home, away, start, channel, **{'competition': 'Premier League', **extra})


class FreeOfferTests(unittest.TestCase):
    def test_a_story_with_a_schedule_gives_its_games_in_lisbon_time(self):
        offer = read_offer(STORY, URL, NOW)
        self.assertEqual([(g['start'].isoformat(), g['home'], g['away']) for g in offer['games']], [
            ('2026-12-26T12:30:00+00:00', 'Aston Villa', 'Leeds United'), ('2026-12-26T15:00:00+00:00', 'Fulham', 'Brighton'),
            ('2027-01-01T20:15:00+00:00', 'Newcastle', "Nott'm Forest")])
        summer = read_offer(STORY.replace('26 de dezembro', '15 de agosto'), URL, datetime(2026, 8, 10, tzinfo=timezone.utc))
        self.assertEqual(summer['games'][0]['start'].isoformat(), '2026-08-15T11:30:00+00:00')

    def test_a_story_about_one_game_frees_only_that_game(self):
        html = STORY.replace('Duas jornadas com jogos grátis', 'Vê grátis o Hull x Liverpool! Data, hora e como ver')
        self.assertEqual([(g['start'], g['home'], g['away']) for g in read_offer(html, URL, NOW)['games']], [(None, 'Hull', 'Liverpool')])
        rows = [game('Hull City', 'Liverpool'), game(channel='DAZN 2'), game('Hull City', 'Liverpool', '2027-04-10T12:20:00+00:00')]
        self.assertEqual(mark_free(rows, [read_offer(html, URL, NOW)], NOW), [])
        self.assertEqual([bool(r.get('free_channels')) for r in rows], [True, False, False])

    def test_stories_that_do_not_clearly_offer_games_are_ignored(self):
        self.assertIsNone(read_offer(STORY.replace('conta gratuita', 'subscrição'), URL, NOW))
        self.assertIsNone(read_offer(STORY.replace('Duas jornadas com jogos grátis', 'Resumos grátis'), URL, NOW))
        self.assertIsNone(read_offer(STORY.replace('Duas jornadas', 'Futebol feminino: duas jornadas'), URL, NOW))

    def test_only_dazn_stories_that_say_free_are_opened(self):
        html = ('<a href="/pt-PT/news/futebol/jogos-gratis/1?x=1">a</a><a href="/pt-PT/news/futebol/jogos-gratis/1">a</a>'
                '<a href="/pt-PT/news/futebol/classificacao/2">b</a><a href="https://example.com/news/gratis/3">c</a>')
        self.assertEqual(offer_links(html), ['https://www.dazn.com/pt-PT/news/futebol/jogos-gratis/1'])

    def test_the_offer_is_an_extra_channel_and_the_tv_channel_stays_paid(self):
        rows = [game(), game(channel='SPORT TV 1', home='Fulham', away='Brighton', start='2026-12-26T14:50:00+00:00')]
        missing = mark_free(rows, [read_offer(STORY, URL, NOW)], NOW)
        self.assertEqual(rows[0]['channels'], ['DAZN 1', APP_CHANNEL])
        self.assertEqual(rows[0]['free_channels'], {APP_CHANNEL: {'account': True, 'source_url': URL}})
        self.assertNotIn('free_channels', rows[1])  # The guide has it on another broadcaster.
        self.assertEqual([(m['home_team'], m['channels'], m['competition']) for m in missing], [('Newcastle', [APP_CHANNEL], 'Premier League')])

    def test_a_free_game_the_guide_lacks_needs_an_official_fixture(self):
        def run(*events):
            async def kickoffs(rows):
                return football(*events)
            async def none(previous):
                return []
            offer = {**confirmed_offers()[0], 'games': [{'start': datetime(2026, 12, 30, 19, 30, tzinfo=timezone.utc),
                                                         'home': 'Coventry City', 'away': 'Brentford'}]}
            with patch('app.official_kickoffs.fetch_kickoffs', kickoffs), patch.object(free_offers, 'fetch_offers', none), \
                    patch.object(free_offers, 'confirmed_offers', lambda: [offer]), patch.object(free_offers, 'datetime', wraps=datetime) as clock:
                clock.now.return_value = NOW
                return asyncio.run(with_free_offers([]))
        self.assertEqual(run(), [])
        [added] = run(event('Coventry City', 'Brentford', '2026-12-30T19:30Z'))
        self.assertTrue(added['kickoff_verified'] and added['kickoff_source_url'] and added['channels'] == [APP_CHANNEL])

    def test_an_offer_ends_when_its_page_stops_saying_so_but_not_when_the_page_fails(self):
        before = game()
        mark_free([before], [read_offer(STORY, URL, NOW)], NOW)
        self.assertEqual(without_offers(before)['channels'], ['DAZN 1'])
        self.assertNotIn('free_channels', without_offers(before))

        def offers(status, body=''):
            async def get(client, url):
                return httpx.Response(status if url == URL else 200, text=body, request=httpx.Request('GET', url))
            with patch.object(free_offers, 'get_with_retry', get):
                return asyncio.run(fetch_offers([before], NOW))
        self.assertEqual(offers(200, '<main><h1>Outro texto</h1></main>'), [])
        self.assertEqual([g['home'] for o in offers(503) for g in o['games']], ['Aston Villa'])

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
