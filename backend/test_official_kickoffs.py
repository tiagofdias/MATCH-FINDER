import asyncio
import json
import unittest
from datetime import datetime, timedelta, timezone
from unittest.mock import patch

import httpx

from app.official_kickoffs import (apply_kickoffs, fetch_kickoffs, indoor_list, matchday_file, read_confirmed, read_espn,
                                   read_fpb, read_matchday)
from app.scrapers.xmltv import CHANNEL_MAPPING, XMLTVScraper
from app.tv_guide_fallback import build_schedule
from test_export_invariants import find_violations

PATH = 'data/POR_2_liga-portugal-2/fixtures_2627.csv'


def row(home='Benfica', away='Sporting', start='2026-12-29T20:25:00+00:00', channel='Benfica TV', **extra):
    return {**dict(id=7, home_team=home, away_team=away, kickoff_time=start, time_basis='broadcast', kickoff_verified=False,
                   classification_verified=True, kickoff_source_url=None, channels=[channel], sport='Futebol',
                   gender='Masculino', squad=None, competition='Liga Portugal', stream_url=None, broadcast_urls={},
                   broadcast_evidence=[{'channel': channel}], broadcast_start_times={channel: start}), **extra}


def event(home='Benfica', away='Sporting CP', date='2026-12-29T20:45Z', status='STATUS_SCHEDULED', number=1, valid=True):
    sides = [{'homeAway': side, 'team': {'displayName': name}} for side, name in (('home', home), ('away', away))]
    return {'date': date, 'status': {'type': {'name': status}}, 'links': [{'href': f'https://www.espn.com/game/{number}'}],
            'competitions': [{'timeValid': valid, 'competitors': sides}]}


def football(*events):
    return {'soccer/all': read_espn({'events': list(events)})}


class OfficialKickoffTests(unittest.TestCase):
    def test_official_kickoff_replaces_the_broadcast_start(self):
        [game] = apply_kickoffs([row()], football(event()))
        self.assertEqual(game['kickoff_time'], '2026-12-29T20:45:00+00:00')
        self.assertTrue(game['kickoff_verified'] and game['kickoff_source_url'].startswith('https://'))
        self.assertEqual((game['time_basis'], game['id']), ('official', 7))
        self.assertEqual(game['broadcast_start_times'], {'Benfica TV': '2026-12-29T20:25:00+00:00'})

    def test_game_stays_on_broadcast_time_without_a_sure_fixture(self):
        for name, events in {
            'nothing listed': [], 'other clubs': [event('Porto', 'Nacional')], 'reserves': [event('Benfica B', 'Sporting CP B')],
            'one club only': [event('Benfica', 'Braga')], 'another day': [event(date='2026-12-30T20:45Z')],
            'postponed': [event(status='STATUS_POSTPONED')], 'time not set': [event(valid=False)],
            'two candidates': [event(), event(date='2026-12-29T21:00Z', number=2)],
        }.items():
            with self.subTest(name):
                [game] = apply_kickoffs([row()], football(*events))
                self.assertEqual((game['time_basis'], game['kickoff_verified'], game['kickoff_time']),
                                 ('broadcast', False, '2026-12-29T20:25:00+00:00'))

    def test_a_game_in_no_public_list_uses_the_time_confirmed_by_hand(self):
        # 5 Jan 2027: the site said 20:05, when the programme starts; the game is at 20:15.
        cup = row('FC Porto', 'Benfica', '2027-01-05T20:05:00+00:00', 'SPORT TV 1', competition='Taça da Liga')
        women, final = {**cup, 'gender': 'Feminino'}, {**cup, 'home_team': 'Benfica', 'away_team': 'Sporting', 'kickoff_time': '2027-01-09T20:00:00+00:00'}
        fixtures = {'soccer/all': [], **read_confirmed()}
        self.assertEqual([apply_kickoffs([dict(r)], fixtures)[0]['kickoff_time'][:16] for r in (cup, women, final)],
                         ['2027-01-05T20:15', '2027-01-05T20:05', '2027-01-09T20:15'])

    def test_games_confirmed_from_one_page_stay_apart_in_every_sport(self):
        # 30 Dec 2026: the men's game was confirmed, on the page that also lists the women's.
        games = [row('Sporting', 'Gdrar', '2026-12-30T15:25:00+00:00', 'Sporting TV', sport='Basquetebol', gender='Feminino'),
                 row('Sporting', 'Benfica', '2026-12-30T19:20:00+00:00', 'Sporting TV', sport='Basquetebol'),
                 row('Venda Nova', 'Benfica', '2026-12-30T19:24:00+00:00', 'SPORT TV 2', sport='Futsal'),
                 row('Sporting', 'Benfica', '2026-12-30T19:20:00+00:00', 'DAZN 1', sport='Futsal')]
        self.assertEqual([g['kickoff_time'][11:16] for g in apply_kickoffs(games, read_confirmed())], ['15:30', '19:20', '19:30', '19:30'])

    def test_lourosa_is_found_under_the_name_the_fixture_list_uses(self):
        fixtures = read_matchday('gw,date,time,home,away\n16,2026-12-30,21:15,Lusitania FC,Leiria\n', PATH)
        [game] = apply_kickoffs([row('Lourosa FC', 'União de Leiria', '2026-12-30T20:04:00+00:00', 'SPORT TV 3',
                                     competition='Liga Portugal 2')], {PATH: fixtures})
        self.assertEqual(game['kickoff_time'][11:16], '20:15')

    def test_basketball_federation_agenda_keeps_men_and_women_apart(self):
        slide = '<h4 class="agenda-date">%s</h4><h2 class="x">%s</h2><h5>Liga Betclic %s</h5>\n<h3>%s  vs %s </h3>'
        text = ''.join(slide % game for game in (('30 Dezembro', '15:30', 'Feminina', 'Sporting CP', 'GDRAR REMAX Évora'),
                                                 ('30 Dezembro', '19:30', 'Masculina', 'Sporting CP', 'SL Benfica'),
                                                 ('3 Janeiro', '16:00', 'Feminina', 'GDRAR REMAX Évora', 'CDE Francisco Franco CUF')))
        fixtures = read_fpb(text, datetime(2026, 12, 30, tzinfo=timezone.utc))
        ball = dict(sport='Basquetebol', competition='Basquetebol - Liga Portuguesa')
        games = [row('Sporting', 'Gdrar', '2026-12-30T15:25:00+00:00', 'Sporting TV', gender='Feminino', **ball),
                 row('Sporting', 'Benfica', '2026-12-30T19:20:00+00:00', 'DAZN 4', **ball),
                 row('Gdrar', 'Francisco Franco', '2027-01-03T15:50:00+00:00', 'DAZN 4', gender='Feminino', **ball)]
        self.assertEqual([g['kickoff_time'][:16] for g in apply_kickoffs(games, fixtures)],
                         ['2026-12-30T15:30', '2026-12-30T19:30', '2027-01-03T16:00'])

    def test_futsal_uses_the_stored_lisbon_time_not_the_one_shown_to_a_reader_abroad(self):
        league = """<div title="FC Famalicão – Rio Ave FC, 12ª Jornada"
            onclick="location.href='/pt/gamesheet/31837'">2 jan <b>03:00</b></div>
            <div title="SC Braga – AD Fundão, 12ª Jornada"\n onclick="location.href='/pt/gamesheet/31839'"></div>"""
        page = '<i>03:00 (hora US)</i> {&quot;updatemach&quot;:[{&quot;id&quot;:31837,&quot;date&quot;:&quot;2027-01-02 11:00:00&quot;}]}'
        asked = []

        async def get(client, url):
            asked.append(url)
            return httpx.Response(200, text=page if 'gamesheet' in url else league, request=httpx.Request('GET', url))

        game = row('Famalicão', 'Rio Ave', '2027-01-02T10:55:00+00:00', 'Canal 11', sport='Futsal', competition='Futsal - Liga Placard')
        with patch('httpx.AsyncClient.get', get):
            fixtures = asyncio.run(fetch_kickoffs([game]))
        self.assertEqual(asked, ['https://futsalportugal.com/pt/maincompetition/26', 'https://futsalportugal.com/pt/gamesheet/31837'])
        self.assertEqual(apply_kickoffs([game], fixtures)[0]['kickoff_time'][11:16], '11:00')

    def test_eurocup_game_is_found_when_the_guide_translates_a_club(self):
        side = lambda name: {'club': {'name': name}}
        data = {'data': [{'utcDate': f'2026-12-30T{at}:00Z', 'confirmedDate': True, 'confirmedHour': sure, 'identifier': f'U2026_{n}',
                          'local': side('Cedevita Olimpija Ljubljana'), 'road': side('Aris Thessaloniki Betsson')}
                         for n, at, sure in ((1, '17:30', True), (2, '17:45', False))]}

        async def get(client, url):
            return httpx.Response(200, json=data, request=httpx.Request('GET', url))

        game = row('Olimpija Ljubjana', 'Aris Salónica', '2026-12-30T17:24:00+00:00', 'SPORT TV 3', sport='Basquetebol',
                   competition='Basquetebol - EuroCup')
        with patch('httpx.AsyncClient.get', get):
            fixtures = asyncio.run(fetch_kickoffs([game]))
        self.assertEqual(apply_kickoffs([game], fixtures)[0]['kickoff_time'][11:16], '17:30')
        self.assertIsNone(indoor_list({**game, 'gender': 'Feminino'}))
        self.assertIsNone(indoor_list({**game, 'squad': 'Sub-19'}))

    def test_liga_portugal_game_uses_the_time_on_its_own_page(self):
        # The calendar is rebuilt once a day; the page already has a change announced today.
        event = 'BEGIN:VEVENT\r\nDTSTART:%s\r\nSUMMARY:%s\r\nURL:https://www.ligaportugal.pt/match/20262027/ligaportugalbetclic/%s\r\nEND:VEVENT\r\n'
        calendar = 'BEGIN:VCALENDAR\r\n' + ''.join(event % game for game in (
            ('20270124T000000Z', 'SL Benfica - Casa Pia AC', '19/\r\n 5'), ('20260810T193000Z', 'Casa Pia AC - SL Benfica', '2/5')))
        data = [{'matchDate': 1, 'homeTeam': 2, 'awayTeam': 4}, '2027-01-25T20:15:00Z', {'name': 3}, 'SL Benfica', {'name': 5}, 'Casa Pia AC']
        page = f'<script id="__NUXT_DATA__" type="application/json">{json.dumps(data)}</script>'
        game = row('Benfica', 'Casa Pia', '2027-01-25T20:00:00+00:00')
        for name, status, text, found in (('changed today', 200, page, ('official', '2027-01-25T20:15')),
                                          ('page down, no time set yet', 404, '', ('broadcast', '2027-01-25T20:00')),
                                          ('page redesigned', 200, '<html>', ('broadcast', '2027-01-25T20:00'))):
            asked = []

            async def get(client, url):
                asked.append(url)
                request = httpx.Request('GET', url)
                if '/match/' in url:
                    return httpx.Response(status, text=text, request=request)
                return httpx.Response(200, request=request, **({'text': calendar} if url.endswith('.ics') else {'json': {}}))

            with self.subTest(name), patch('httpx.AsyncClient.get', get):
                [result] = apply_kickoffs([dict(game)], asyncio.run(fetch_kickoffs([game])))
                self.assertEqual((result['time_basis'], result['kickoff_time'][:16]), found)
                self.assertEqual([url[-4:] for url in asked if '/match/' in url], ['19/5'])

    def test_one_game_found_in_two_lists_is_one_row(self):
        kickoff = datetime(2026, 12, 29, 20, 45, tzinfo=timezone.utc)
        liga = {'kickoff': kickoff, 'home': ['SL Benfica'], 'away': ['Sporting CP'], 'single_league': False, 'url': 'https://www.ligaportugal.pt/match/1'}
        rows = apply_kickoffs([row(), row('SL Benfica', 'Sporting CP', '2026-12-29T20:30:00+00:00', 'SPORT TV 1', competition='Futebol')],
                              {**football(event()), 'https://www.ligaportugal.pt/calendars-ics/ligaportugalbetclic.ics': [liga]})
        self.assertEqual([r['channels'] for r in rows], [['Benfica TV', 'SPORT TV 1']])

    def test_clubs_the_guide_translates_are_recognised(self):
        [game] = apply_kickoffs([row('Brest', 'Marselha', '2027-01-02T15:54:00+00:00', competition='Liga Francesa')],
                                football(event('Brest', 'Marseille', '2027-01-02T16:00Z')))
        self.assertEqual((game['time_basis'], game['kickoff_time'][11:16]), ('official', '16:00'))

    def test_women_and_youth_never_take_a_mens_kickoff(self):
        for extra in ({'gender': 'Feminino'}, {'squad': 'Sub-19'}):
            self.assertEqual(apply_kickoffs([row(**extra)], football(event()))[0]['time_basis'], 'broadcast')

    def test_one_recognised_club_is_enough_only_inside_a_single_league(self):
        data = {'events': [event('Florida Panthers', 'Tampa Bay Lightning', '2026-12-26T23:00Z')]}
        game = row('Florida Phantoms', 'Tampa Bay Lightning', '2026-12-26T22:58:00+00:00', 'SPORT TV 2',
                   sport='Hóquei no Gelo', competition='Hóquei - NHL')
        [found] = apply_kickoffs([game], {'hockey/nhl': read_espn(data, True)})
        self.assertEqual(found['kickoff_time'], '2026-12-26T23:00:00+00:00')

    def test_two_spellings_of_one_game_become_one_row(self):
        rows = apply_kickoffs([row(), row('SL Benfica', 'Sporting CP', '2026-12-29T20:30:00+00:00', 'SPORT TV 1')],
                              football(event()))
        self.assertEqual([r['channels'] for r in rows], [['Benfica TV', 'SPORT TV 1']])

    def test_kickoff_never_makes_the_export_gate_drop_a_game(self):
        rows = [row('Arsenal', 'Chelsea', '2026-12-29T18:00:00+00:00', 'SPORT TV 1'),
                row('Coimbrões', 'GDESSA', '2026-12-29T19:10:00+00:00', 'SPORT TV 1', sport='Basquetebol')]
        rows = apply_kickoffs(rows, football(event('Arsenal', 'Chelsea', '2026-12-29T19:15Z')))
        self.assertEqual(find_violations({'groups': [{'matches': rows}]}), [])
        self.assertEqual(len(rows), 2)

    def test_matchday_times_are_utc_plus_one_and_link_to_their_line(self):
        text = 'gw,date,time,home,away\n16,2026-12-27,,A,B\n16,2026-12-27,12:00,Chaves,Torreense\n'
        [fixture] = read_matchday(text, PATH)
        self.assertEqual(fixture['kickoff'], datetime(2026, 12, 27, 11, tzinfo=timezone.utc))
        self.assertTrue(fixture['url'].endswith(f'{PATH}?plain=1#L3'))
        game = row('GD Chaves', 'Torreense', '2026-12-27T10:49:00+00:00', 'SPORT TV 1', competition='Liga Portugal 2')
        self.assertEqual(matchday_file(game), PATH)
        self.assertEqual(matchday_file({**game, 'kickoff_time': '2027-05-10T10:00:00+00:00'}), PATH)
        self.assertEqual(matchday_file({**game, 'kickoff_time': '2027-08-10T10:00:00+00:00'}), PATH.replace('2627', '2728'))
        self.assertEqual(apply_kickoffs([game], {PATH: [fixture]})[0]['time_basis'], 'official')

    def test_a_busy_server_is_asked_again_and_a_dead_one_is_left_out(self):
        game = row('GD Chaves', 'Torreense', '2026-12-27T10:49:00+00:00', 'SPORT TV 1', competition='Liga Portugal 2')
        text = 'gw,date,time,home,away\n16,2026-12-27,12:00,Chaves,Torreense\n'
        for name, answers, found in (('busy once', [503, 200], 1), ('unreachable once', [None, 200], 1), ('dead', [503] * 3, 0)):
            left = list(answers)

            async def get(client, url):
                request = httpx.Request('GET', url)
                if 'espn' in url or 'ligaportugal' in url:
                    return httpx.Response(200, json={}, request=request)
                status = left.pop(0)
                if status is None:
                    raise httpx.ConnectError('down', request=request)
                return httpx.Response(status, text=text, request=request)

            with self.subTest(name), patch('app.retry.RETRY_AFTER', (0, 0)), patch('httpx.AsyncClient.get', get):
                self.assertEqual(len(asyncio.run(fetch_kickoffs([game])).get(PATH, [])), found)
                self.assertEqual(left, [])

    def test_a_busy_tv_guide_is_asked_again(self):
        guide = """<tv><programme channel="%s" start="20261229202500 +0000" stop="20261229224500 +0000">
            <title>Benfica x Sporting</title></programme></tv>""" % next(iter(CHANNEL_MAPPING))
        answers = [503, 503, 200]

        async def get(client, url, **options):
            return httpx.Response(answers.pop(0), text=guide, request=httpx.Request('GET', url))

        feed = {'url': 'https://example.test/guide', 'format': 'xml', 'feed_type': 'operator'}
        with patch('app.retry.RETRY_AFTER', (0, 0)), patch('httpx.AsyncClient.get', get):
            self.assertEqual(len(asyncio.run(XMLTVScraper(feeds=[feed]).fetch_schedule())), 1)

    def test_next_refresh_rebuilds_the_row_so_a_moved_game_is_not_kept(self):
        games = apply_kickoffs([row()], football(event()))
        now = datetime.fromisoformat(games[0]['kickoff_time']) - timedelta(hours=1)
        self.assertEqual(build_schedule([], games, now)[0], [])


if __name__ == '__main__':
    unittest.main()
