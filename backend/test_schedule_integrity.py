import asyncio
import unittest
from datetime import datetime, timezone
from zoneinfo import ZoneInfo
from unittest.mock import patch

from app.models import MATCHES, Match
from app.normalizer import upsert_match
from app.scrapers.rtp import RTPScraper
from app.scrapers.youtube import YouTubeScraper
from scrape_and_export import deduplicate_matches
from app.kickoff import extract_fixture_kickoff


class ScheduleIntegrityTests(unittest.TestCase):
    def setUp(self):
        MATCHES.clear()

    def test_channel_comes_from_row_not_page_filter(self):
        from app.scrapers.zerozero import normalize_zerozero_channel
        self.assertEqual(normalize_zerozero_channel('Sport TV 5', 214), 'SPORT TV5')
        self.assertEqual(normalize_zerozero_channel('Benfica TV', 214), 'Benfica TV')
        self.assertEqual(normalize_zerozero_channel('', 214), '')

    def test_audio_and_watchalongs_are_not_match_broadcasts(self):
        from app.filtering import should_include
        for title in ('Benfica x Porto (Direto) - Relato', 'Benfica x Porto LIVE REACTION', 'Benfica x Porto - WATCHALONG', 'Benfica x Porto - sem imagens'):
            self.assertFalse(should_include(title, extra={'source':'youtube','is_live':True}))

    def test_failed_publication_keeps_previous_schedule(self):
        from unittest.mock import AsyncMock
        from app.scheduler import _run_scrape_cycle
        original = Match('Benfica','Alverca',datetime(2026,11,2,20,15),['Benfica TV'],
            kickoff_verified=True, classification_verified=True, kickoff_source_url='https://example.test/fixture')
        MATCHES['original'] = original
        async def collect():
            from app import normalizer
            normalizer.MATCHES['original'].set_channels(['SPORT TV 5'])
            normalizer.MATCHES['original'].kickoff_verified = True
            normalizer.MATCHES['original'].classification_verified = True
            return {'processed':1, '_claims':[]}
        with patch('app.scheduler._collect_schedule', new=AsyncMock(side_effect=collect)), patch('app.schedule_store.publish', side_effect=RuntimeError('Database unavailable')):
            with self.assertRaises(RuntimeError):
                asyncio.run(_run_scrape_cycle())
        self.assertIs(MATCHES['original'], original)
        self.assertEqual(original.channels, ['Benfica TV'])

    def test_distinct_verified_fixture_ids_do_not_merge(self):
        async def run():
            for fixture in ('senior', 'youth'):
                await upsert_match(None, 'Benfica', 'Porto', datetime(2026, 11, 2, 19),
                    'Canal 11', source='zerozero', extra={'kickoff_verified': True,
                    'kickoff_source_url': f'https://example.test/fixture/{fixture}'})
        with patch('app.normalizer.enrich_match_from_api'):
            asyncio.run(run())
        self.assertEqual(len(MATCHES), 2)

    def test_same_clubs_with_two_fixture_ids_stay_separate_with_their_squad(self):
        import json
        from app.kickoff import extract_fixture_details
        def page(competition):
            event = {'@type': 'SportsEvent', 'sport': 'Soccer', 'homeTeam': {'name': 'Shakhtar Donetsk'},
                     'awayTeam': {'name': 'Sporting'}, 'startDate': '2026-11-03T12:00:00Z',
                     'organizer': {'name': competition}}
            return '<script type="application/ld+json">' + json.dumps(event) + '</script><script>{"gender":"Masculino"}</script>'
        youth = extract_fixture_details(page('UEFA Youth League 26/27'), 'Shakhtar Donetsk', 'Sporting')
        senior = extract_fixture_details(page('UEFA Champions League 26/27'), 'Shakhtar Donetsk', 'Sporting')
        self.assertEqual((youth['squad'], senior['squad']), ('Sub-19', None))
        async def run():
            for fid, hour, squad in (('12650721', 12, 'Sub-19'), ('12624796', 17, None)):
                url = f'https://www.zerozero.pt/jogo/2026-11-03-shakhtar-donetsk-sporting/{fid}'
                await upsert_match(None, 'Shakhtar Donetsk', 'Sporting', datetime(2026, 11, 3, hour),
                    'DAZN 1', source='zerozero', squad=squad, extra={'kickoff_verified': True,
                    'kickoff_source_url': url, 'fixture_url': url, 'fixture_id': fid})
        with patch('app.normalizer.enrich_match_from_api'):
            asyncio.run(run())
        self.assertEqual(sorted(MATCHES), ['zz:12624796', 'zz:12650721'])
        self.assertEqual(MATCHES['zz:12650721'].squad, 'Sub-19')
        self.assertEqual(MATCHES['zz:12650721'].id, 12650721)  # Stable across runs.
        self.assertIsNone(MATCHES['zz:12624796'].squad)

    def test_fixture_page_data_for_another_date_is_rejected(self):
        from app.scrapers.zerozero import kickoff_matches_url
        url = 'https://www.zerozero.pt/jogo/2026-11-11-portugal-andorra/12329700'
        self.assertTrue(kickoff_matches_url(datetime(2026, 11, 11, 15, tzinfo=timezone.utc), url))
        self.assertTrue(kickoff_matches_url(datetime(2026, 11, 11, 23, 30, tzinfo=ZoneInfo('Europe/Lisbon')), url))
        self.assertFalse(kickoff_matches_url(datetime(2026, 11, 12, 15, tzinfo=timezone.utc), url))
        # Seen live: the page's JSON-LD said 2026-01-17 and "Austria 81/82" for this fixture.
        self.assertFalse(kickoff_matches_url(datetime(2026, 1, 17, 15, tzinfo=timezone.utc), url))

    def test_scrambled_page_date_is_rebuilt_from_url_and_listing(self):
        from app.scrapers.zerozero import kickoff_from_url_and_page
        url = 'https://www.zerozero.pt/jogo/2026-11-15-sporting-benfica/12327926'
        listing = datetime(2026, 11, 15, 18, 30)  # TV row start, UTC-naive.
        # Seen live: the same page said 2026-02-12T18:30+00:00 and 2026-07-25T18:30+01:00.
        for scrambled in (datetime(2026, 2, 12, 18, 30), datetime(2026, 7, 25, 18, 30)):
            kickoff = kickoff_from_url_and_page(scrambled, url, listing)
            self.assertEqual(kickoff, datetime(2026, 11, 15, 18, 30, tzinfo=timezone.utc))
        # Summer: Lisbon wall clock 20:00 on a WEST date is 19:00 UTC.
        summer = kickoff_from_url_and_page(datetime(2026, 1, 3, 20), 'https://www.zerozero.pt/jogo/2026-07-03-a-b/1',
                                           datetime(2026, 7, 3, 19))
        self.assertEqual(summer, datetime(2026, 7, 3, 19, tzinfo=timezone.utc))
        # A time far from the TV listing is not trusted.
        self.assertIsNone(kickoff_from_url_and_page(datetime(2026, 2, 12, 9), url, listing))
        self.assertIsNone(kickoff_from_url_and_page(datetime(2026, 2, 12, 18, 30), 'https://example.test/x', listing))

    def test_heading_decides_womens_fixture_despite_noisy_gender_field(self):
        import json
        from app.kickoff import extract_fixture_details
        event = {'@type': 'SportsEvent', 'sport': 'Volleyball', 'homeTeam': {'name': 'FC Porto'},
                 'awayTeam': {'name': 'SC Braga'}, 'startDate': '2026-04-22T15:00:00+01:00'}
        html = ('<h1>FC Porto [Voleibol Feminino] vs SC Braga [Voleibol Feminino]</h1>'
                '<script type="application/ld+json">' + json.dumps(event) + '</script>'
                '<script>{"gender":"Feminino"} {"gender":"Masculino"}</script>')
        details = extract_fixture_details(html, 'FC Porto', 'SC Braga')
        self.assertEqual(details['gender'], 'Feminino')
        self.assertEqual(details['local_kickoff'], datetime(2026, 4, 22, 15))

    def test_broadcast_listing_with_two_candidate_fixtures_attaches_to_neither(self):
        from app.normalizer import AmbiguousFixture
        for fid in ('1', '2'):
            MATCHES[fid] = Match('Benfica', 'Porto', datetime(2026, 11, 2, 19), ['SPORT TV 1'],
                kickoff_verified=True, classification_verified=True,
                kickoff_source_url=f'https://www.zerozero.pt/jogo/benfica-porto/{fid}')
        with self.assertRaises(AmbiguousFixture):
            asyncio.run(upsert_match(None, 'Benfica', 'Porto', datetime(2026, 11, 2, 19, 30),
                'RTP 1', source='xmltv'))
        self.assertTrue(all(m.channels == ['SPORT TV 1'] for m in MATCHES.values()))
        # And a listing with no fixture at all never creates one.
        self.assertIsNone(asyncio.run(upsert_match(None, 'Braga', 'Vitória', datetime(2026, 11, 2, 19),
            'RTP 1', source='xmltv')))
        self.assertEqual(len(MATCHES), 2)

    def test_bracket_slots_and_season_suffixes(self):
        from app.normalizer import is_unresolved_team, normalize_competition_name, teams_compatible
        self.assertTrue(is_unresolved_team('W45') and is_unresolved_team('L46'))
        self.assertFalse(is_unresolved_team('Wolves'))
        self.assertEqual(normalize_competition_name('UEFA Champions League 26/27'), 'UEFA Champions League')
        self.assertEqual(normalize_competition_name('UEFA Youth League 26/27'), 'UEFA Youth League')
        self.assertEqual(normalize_competition_name('UEFA Nations League C 2026/27'), 'UEFA Nations League C')
        self.assertEqual(normalize_competition_name('Mundial Sub-17 2026'), 'Mundial Sub-17 2026')
        self.assertEqual(normalize_competition_name('AFC Champions League Elite 26/27'), 'AFC Champions League Elite')
        self.assertEqual(normalize_competition_name('Andebol - EHF Euro 2026'), 'Andebol - EHF Euro 2026')
        self.assertTrue(teams_compatible('Shakhtar', 'Shakhtar Donetsk'))
        self.assertTrue(teams_compatible('Atl. Madrid', 'Atlético Madrid'))
        self.assertFalse(teams_compatible('Porto', 'Porto B'))
        self.assertFalse(teams_compatible('Benfica B', 'Benfica Braga'))

    def test_channels_are_not_removed_by_assumed_exclusivity(self):
        match = Match('Benfica', 'Porto', datetime(2026, 11, 1),
                      ['RTP1', 'SIC', 'SPORTTV1', 'DAZN 1', 'LivemodeTV', 'RTP 1'])
        self.assertEqual(match.channels, ['RTP 1', 'SIC', 'SPORT TV 1', 'DAZN 1', 'LivemodeTV'])
        self.assertTrue(match.to_dict()['kickoff_time'].endswith('+00:00'))

    def test_dedup_preserves_opponents_rematches_and_authoritative_time(self):
        def row(away, day, source='xmltv', hour='18:48', channels=None):
            return dict(home_team='Benfica', away_team=away, sport='Futebol', gender='Masculino',
                kickoff_time=f'2026-11-{day}T{hour}:00+00:00', source=source,
                channels=channels or ['RTP 1'], competition='Liga Portugal')
        epg = row('Porto', '01')
        epg['competition'] = 'Broadcast of the Portuguese league'
        result = deduplicate_matches([epg,
            row('Porto', '01', 'zerozero', '19:07', ['SPORT TV 1']),
            row('Braga', '01'), row('Porto', '05'), row('Porto B', '01')])
        self.assertEqual(len(result), 4)
        self.assertIn('19:07', result[0]['kickoff_time'])
        self.assertEqual(result[0]['channels'], ['RTP 1', 'SPORT TV 1'])

    def test_upsert_preserves_exact_minutes_and_recurring_fixtures(self):
        async def run():
            for day in (1, 5):  # A return leg has its own fixture page.
                await upsert_match(None, 'Benfica', 'Porto', datetime(2026, 11, day, 19, 7),
                    'SPORT TV 1', source='zerozero', extra={
                        'kickoff_verified': True, 'kickoff_source_url': f'https://www.zerozero.pt/jogo/fixture/{day}'})
            await upsert_match(None, 'SL Benfica', 'FC Porto', datetime(2026, 11, 1, 18, 50),
                'RTP Desporto', source='xmltv')
        with patch('app.normalizer.enrich_match_from_api'):
            asyncio.run(run())
        self.assertEqual(len(MATCHES), 2)
        match = next(m for m in MATCHES.values() if m.kickoff_time.day == 1)
        self.assertEqual((match.kickoff_time.hour, match.kickoff_time.minute), (19, 7))
        self.assertIn('RTP Desporto', match.channels)
        self.assertTrue(match.kickoff_verified)

    def test_broadcast_start_can_never_override_verified_kickoff(self):
        async def run():
            await upsert_match(None, 'Benfica', 'Porto', datetime(2026, 11, 1, 20),
                'SPORT TV 1', source='zerozero', extra={'kickoff_verified': True,
                    'kickoff_source_url': 'https://www.zerozero.pt/jogo/fixture/1'})
            await upsert_match(None, 'Benfica', 'Porto', datetime(2026, 11, 1, 19, 15),
                'RTP Desporto', source='rtp_youtube', stream_url='https://www.youtube.com/watch?v=abc')
        with patch('app.normalizer.enrich_match_from_api'):
            asyncio.run(run())
        match = next(iter(MATCHES.values()))
        self.assertEqual(match.kickoff_time.hour, 20)
        self.assertIn('RTP Desporto', match.channels)
        self.assertEqual(match.broadcast_urls['RTP Desporto'], 'https://www.youtube.com/watch?v=abc')
        self.assertIn('19:15', match.broadcast_start_times['RTP Desporto'])

    def test_fixture_evidence_requires_both_teams_and_timezone(self):
        import json
        event = {'@type': 'SportsEvent', 'homeTeam': {'name': 'Benfica'},
                 'awayTeam': {'name': 'Porto'}, 'startDate': '2026-07-01T20:07:00+01:00'}
        def html():
            return '<script type="application/ld+json">' + json.dumps(event) + '</script>'
        dt = extract_fixture_kickoff(html(), 'Benfica', 'Porto')
        self.assertEqual((dt.hour, dt.minute), (19, 7))
        self.assertIsNone(extract_fixture_kickoff(html(), 'Benfica', 'Braga'))
        event['startDate'] = '2026-07-01T20:07:00'
        self.assertIsNone(extract_fixture_kickoff(html(), 'Benfica', 'Porto'))

    def test_unverified_broadcast_is_not_returned_by_api(self):
        from app.router import _group_by_date
        match = Match('Benfica', 'Porto', datetime(2026, 11, 1), ['RTP Desporto'], source='rtp_youtube')
        self.assertEqual(_group_by_date([match]), [])

    def test_rtp_youtube_scheduled_match_passes_broadcast_filter(self):
        from app.filtering import should_include
        from app.scrapers.youtube import RTPYouTubeScraper
        event = RTPYouTubeScraper()._make_event('Benfica vs Austria Viena',
            '2026-11-11T18:30:00Z', 'https://www.youtube.com/watch?v=abc')
        self.assertTrue(should_include(event.title, event.competition, event.extra))
        self.assertEqual(event.channel, 'RTP Desporto')
        self.assertFalse(event.extra.get('kickoff_verified', False))

    def test_studio_coverage_is_not_a_broadcast_even_when_live(self):
        from app.filtering import should_include
        title = 'V+ Futebol: Estúdio Estádio - Benfica x Alverca - Pré Match,O Jogo, Tempo Final'
        for channel in ('V+ TVI', 'RTP 1', 'SPORT TV 1'):
            for field in ('title', 'sub_title', 'description'):
                with self.subTest(channel=channel, field=field):
                    metadata = {'source': 'xmltv', 'channel': channel, 'duration_minutes': 180,
                                'feed_type': 'official', 'description': 'Em direto'}
                    programme = title if field == 'title' else 'Benfica x Alverca (Direto)'
                    if field != 'title':
                        metadata[field] = title
                    self.assertFalse(should_include(programme, 'Liga Portugal', metadata))
        self.assertFalse(should_include('V+ Futebol', extra={'channel': 'V+ TVI'}))

    def test_actual_benfica_broadcast_is_kept_with_stadium_in_description(self):
        from app.filtering import should_include
        self.assertTrue(should_include('Benfica x Alverca (Direto)', 'Liga Portugal',
            {'source': 'xmltv', 'channel': 'Benfica TV', 'duration_minutes': 120,
             'description': 'Transmissão em direto do encontro no Estádio da Luz.'}))

    def test_previous_export_does_not_restore_old_broadcasters(self):
        from scrape_and_export import load_existing_matches
        load_existing_matches()
        self.assertTrue(MATCHES)
        self.assertTrue(all(not m.channels and not m.broadcast_urls and not m.stream_url
                            for m in MATCHES.values()))

    def test_scrape_rebuilds_channels_and_evicts_old_studio_claim(self):
        from app.scheduler import _run_scrape_cycle
        from app.scrapers.base import RawEvent
        from unittest.mock import AsyncMock, PropertyMock
        from app.config import Settings
        match = Match('Benfica', 'Alverca', datetime(2026, 11, 2, 20, 15),
            ['V+ TVI', 'Benfica TV'], source='zerozero', kickoff_verified=True,
            classification_verified=True,
            kickoff_source_url='https://www.zerozero.pt/jogo/fixture/1')
        MATCHES['fixture'] = match
        studio = RawEvent(title='V+ Futebol', start_time=match.kickoff_time, channel='V+ TVI',
            extra={'source': 'xmltv', 'channel': 'V+ TVI',
                   'description': 'Estúdio Estádio - Benfica x Alverca - Pré Match, O Jogo, Tempo Final'})
        actual = RawEvent(title='Benfica x Alverca (Direto)', start_time=match.kickoff_time,
            channel='Benfica TV', extra={'source': 'xmltv', 'channel': 'Benfica TV', 'source_url': 'https://example.test/epg.xml'})
        with patch('app.scrapers.xmltv.XMLTVScraper.fetch_schedule', new=AsyncMock(return_value=[studio, actual])), \
             patch('app.scrapers.rtp.RTPScraper.fetch_schedule', new=AsyncMock(return_value=[])), \
             patch('app.scrapers.dazn.DAZNScraper.fetch_schedule', new=AsyncMock(return_value=[])), \
             patch('app.scrapers.uefa.fetch_fixtures', new=AsyncMock(return_value={})), \
             patch('app.scrapers.youtube.YouTubeScraper.fetch_schedule', new=AsyncMock(return_value=[])), \
             patch('app.scrapers.zerozero.ZeroZeroScraper.fetch_schedule', new=AsyncMock(return_value=[RawEvent(
                 title=actual.title, start_time=actual.start_time, channel=actual.channel,
                 extra={'source': 'zerozero', 'source_url': 'https://example.test/guide',
                        'kickoff_verified': True, 'classification_verified': True, 'sport':'Futebol', 'gender':'Masculino',
                        'kickoff_source_url': match.kickoff_source_url})])), \
             patch('app.competition_classifier.resolve_pending_competitions', new=AsyncMock()), \
             patch('app.schedule_store.publish'), \
             patch.object(Settings, 'gemini_enabled', new_callable=PropertyMock, return_value=False), \
             patch('app.normalizer.enrich_match_from_api'):
            asyncio.run(_run_scrape_cycle())
        published = MATCHES['fixture']
        self.assertEqual(published.channels, ['Benfica TV'])
        self.assertEqual(published.kickoff_time, datetime(2026, 11, 2, 20, 15))
        self.assertEqual(match.channels, ['V+ TVI', 'Benfica TV'])  # Readers kept the old snapshot until publication.

    def test_categories_are_not_guessed_as_mens_football(self):
        from app.normalizer import detect_sport_and_gender
        self.assertEqual(detect_sport_and_gender('Sporting x Valadares Gaia', 'Liga BPI 26/27'),
                         ('Futebol', 'Feminino'))
        self.assertEqual(detect_sport_and_gender('Club A x Club B'), ('Por confirmar', 'Por confirmar'))
        self.assertEqual(detect_sport_and_gender('Club A x Club B', 'NBA'), ('Basquetebol', 'Por confirmar'))

    def test_fixture_categories_come_from_metadata_not_the_club_names(self):
        import json
        from app.kickoff import extract_fixture_details
        event = {'@type': 'SportsEvent', 'sport': 'Handball', 'homeTeam': {'name': 'Sporting'},
            'awayTeam': {'name': 'Benfica'}, 'startDate': '2026-11-02T20:00:00Z'}
        html = '<script type="application/ld+json">' + json.dumps(event) + '</script>'
        html += '<script>var fixture = {"gender":"Feminino"};</script>'
        details = extract_fixture_details(html, 'Sporting', 'Benfica')
        self.assertEqual((details['sport'], details['gender']), ('Andebol', 'Feminino'))
        self.assertTrue(details['classification_verified'])
        event['sport'] = 'Unknown sport'
        html = '<script type="application/ld+json">' + json.dumps(event) + '</script>'
        details = extract_fixture_details(html, 'Sporting', 'Benfica')
        self.assertIsNone(details['sport'])
        self.assertFalse(details['classification_verified'])
        event['sport'] = 'Hóquei no Gelo'
        html = '<script type="application/ld+json">' + json.dumps(event) + '</script>'
        html += '<script>var fixture = {"gender":"Masculino"};</script>'
        details = extract_fixture_details(html, 'Sporting', 'Benfica')
        self.assertEqual(details['sport'], 'Hóquei no Gelo')
        self.assertTrue(details['classification_verified'])

    def test_womens_and_mens_matches_are_not_merged(self):
        base = dict(home_team='Sporting', away_team='Benfica', sport='Futebol',
            kickoff_time='2026-11-02T20:00:00+00:00', channels=['Canal 11'], source='zerozero')
        matches = deduplicate_matches([{**base, 'gender': 'Masculino'}, {**base, 'gender': 'Feminino'}])
        self.assertEqual(len(matches), 2)

    def test_uncategorized_broadcast_cannot_choose_between_men_and_women(self):
        for gender in ('Masculino', 'Feminino'):
            MATCHES[gender] = Match('Sporting', 'Benfica', datetime(2026, 11, 2, 20),
                ['Canal 11'], gender=gender, kickoff_verified=True, classification_verified=True)
        result = asyncio.run(upsert_match(None, 'Sporting', 'Benfica', datetime(2026, 11, 2, 20),
            'RTP Desporto', sport='Futebol', gender='Por confirmar', source='xmltv'))
        self.assertIsNone(result)
        self.assertTrue(all(m.channels == ['Canal 11'] for m in MATCHES.values()))

    def test_studio_audit_keeps_the_channel_that_also_shows_the_match(self):
        from scripts.audit_studio_channels import remove_studio_claims
        from app.scrapers.base import RawEvent
        fixture = dict(home_team='Benfica', away_team='Alverca',
            kickoff_time='2026-11-02T20:15:00+00:00', channels=['V+ TVI', 'Benfica TV'],
            broadcast_urls={}, broadcast_start_times={})
        data = {'groups': [{'date': '2026-11-02', 'matches': [fixture]}]}
        when = datetime(2026, 11, 2, 20, 15)
        studio = 'Estúdio Estádio - Benfica x Alverca - Pré Match, O Jogo, Tempo Final'
        events = [RawEvent(title=studio, start_time=when, channel=ch,
            extra={'source': 'xmltv', 'channel': ch}) for ch in ('V+ TVI', 'Benfica TV')]
        events.append(RawEvent(title='Benfica x Alverca (Direto)', start_time=when,
            channel='Benfica TV', extra={'source': 'xmltv', 'channel': 'Benfica TV'}))
        remove_studio_claims(data, events)
        self.assertEqual(fixture['channels'], ['Benfica TV'])

    def test_youtube_requires_schedule_not_publication_time(self):
        scraper = YouTubeScraper()
        self.assertIsNone(scraper._make_event('Benfica x Porto', None, 'https://youtube.com/watch?v=1'))
        event = scraper._make_event('Benfica x Porto', '2026-11-01T19:07:00Z', 'https://youtube.com/watch?v=1')
        self.assertEqual(event.start_time.hour, 19)
        self.assertEqual(event.extra['url'], 'https://youtube.com/watch?v=1')
        self.assertFalse(event.extra.get('kickoff_verified', False))

    def test_rtp_calendar_converts_lisbon_dst(self):
        template = '''<h2 class="schedule-month-name">{month}</h2>
        <div class="schedule"><a href="https://www.rtp.pt/play/direto/rtpdesporto">
        <p class="schedule-title">Benfica vs Porto</p><p class="schedule-day">01</p>
        <p class="schedule-start-hour">19:07</p><p class="schedule-external-url">RTP Desporto</p>
        </a></div>'''
        for month, month_num, utc_hour in [('julho', 7, 18), ('novembro', 11, 19)]:
            events = RTPScraper().parse_schedule(template.format(month=month),
                datetime(2026, month_num, 1, tzinfo=ZoneInfo('Europe/Lisbon')))
            self.assertEqual(events[0].start_time.hour, utc_hour)
            self.assertEqual(events[0].start_time.minute, 7)


if __name__ == '__main__':
    unittest.main()
