import assert from 'node:assert/strict';
import { test } from 'node:test';
import { extractCountryListings } from './newspaper_sections.js';
import { extractScheduledStart } from './fetch_livemode.js';
import { deduplicateFrontendMatches, isPublishable } from '../frontend/src/utils/matchUtils.js';

test('all country headings and category boundaries are respected', () => {
  const items = extractCountryListings(`<nav><a href="/us-newspapers/">US</a></nav>
    <h2><i class="fi fi-pt"></i>Portugal</h2><a href="/publico/">Publico</a>
    <h2>Sports</h2><a href="/marca/">Marca</a>
    <h2><i class="fi fi-jp"></i>Japan</h2><a href="/asahi/">Asahi</a>
    <h2><i class="fi fi-gb"></i>UK</h2><a href="/guardian/">Guardian</a>`);
  assert.deepEqual(items, [{ slug: 'publico', country: 'PT' }, { slug: 'marca', country: null },
    { slug: 'asahi', country: 'JP' }, { slug: 'guardian', country: 'UK' }]);
});

test('dedup merges broadcasters but preserves other opponents and return legs', () => {
  const match = { home_team: 'Benfica', away_team: 'Porto', sport: 'Futebol', gender: 'Masculino',
    kickoff_time: '2026-11-01T18:48:00Z', source: 'xmltv', channels: ['RTP 1'] };
  const groups = deduplicateFrontendMatches([{ date: '2026-11-01', matches: [match,
    { ...match, source: 'zerozero', kickoff_time: '2026-11-01T19:07:00Z', channels: ['SPORT TV 1'] },
    { ...match, away_team: 'Braga' }, { ...match, away_team: 'Porto B' }] },
    { date: '2026-11-05', matches: [{ ...match, kickoff_time: '2026-11-05T19:00:00Z' }] }]);
  assert.equal(groups[0].matches.length, 3);
  assert.equal(groups[1].matches.length, 1);
  const merged = groups[0].matches.find(m => m.away_team === 'Porto');
  assert.equal(merged.kickoff_time, '2026-11-01T19:07:00Z');
  assert.deepEqual(merged.channels, ['RTP 1', 'SPORT TV 1']);
});

test('dedup keys on the fixture page: same clubs, two pages stay apart; one page merges', () => {
  const base = { home_team: 'Shakhtar Donetsk', away_team: 'Sporting', sport: 'Futebol', gender: 'Masculino',
    kickoff_verified: true, source: 'zerozero' };
  const youth = { ...base, squad: 'Sub-19', kickoff_time: '2026-11-03T12:00:00Z', channels: ['DAZN 1'],
    kickoff_source_url: 'https://www.zerozero.pt/jogo/2026-11-03-shakhtar-donetsk-sporting/12650721' };
  const senior = { ...base, squad: null, kickoff_time: '2026-11-03T13:00:00Z', channels: ['SPORT TV 5'],
    kickoff_source_url: 'https://www.zerozero.pt/jogo/2026-11-03-shakhtar-donetsk-sporting/12624796' };
  const sameDay = deduplicateFrontendMatches([{ date: '2026-11-03', matches: [youth, senior] }])[0].matches;
  assert.equal(sameDay.length, 2);
  const merged = deduplicateFrontendMatches([{ date: '2026-11-03', matches: [youth,
    { ...youth, kickoff_time: '2026-11-03T15:00:00Z', channels: ['DAZN 2'] }] }])[0].matches;
  assert.equal(merged.length, 1);
  assert.deepEqual(merged[0].channels, ['DAZN 1', 'DAZN 2']);
});

test('video publication dates and completed streams cannot become kickoff times', () => {
  assert.equal(extractScheduledStart('{"publishedAt":"2026-11-01T19:00:00Z"}'), null);
  assert.equal(extractScheduledStart('{"startTimestamp":"2026-11-01T19:07:00Z"}'), '2026-11-01T19:07:00.000Z');
  assert.equal(extractScheduledStart('{"startTimestamp":"2026-11-01T19:00:00Z","endTimestamp":"2026-11-01T21:00:00Z"}'), null);
});

test('a higher-priority broadcast listing cannot replace verified kickoff evidence', () => {
  const fixture = { home_team: 'Benfica', away_team: 'Porto', sport: 'Futebol', gender: 'Masculino',
    kickoff_time: '2026-11-01T20:00:00Z', source: 'loaded', channels: ['SPORT TV 1'],
    kickoff_verified: true, kickoff_source_url: 'https://www.zerozero.pt/jogo/fixture/1' };
  const broadcast = { ...fixture, source: 'youtube', kickoff_verified: false,
    kickoff_source_url: null, kickoff_time: '2026-11-01T19:15:00Z', channels: ['RTP Desporto'],
    broadcast_urls: { 'RTP Desporto': 'https://www.youtube.com/watch?v=abc' } };
  for (const matches of [[fixture, broadcast], [broadcast, fixture]]) {
    const result = deduplicateFrontendMatches([{ date: '2026-11-01', matches }])[0].matches;
    assert.equal(result.length, 1);
    assert.equal(result[0].kickoff_time, fixture.kickoff_time);
    assert.equal(result[0].kickoff_source_url, fixture.kickoff_source_url);
    assert.equal(result[0].broadcast_urls['RTP Desporto'], broadcast.broadcast_urls['RTP Desporto']);
  }
});

test('a TV guide row is shown only when it declares its time as the broadcast start', () => {
  const row = { sport: 'Futebol', gender: 'Masculino', classification_verified: true, kickoff_verified: false, kickoff_source_url: null };
  assert.equal(isPublishable(row), false);
  assert.equal(isPublishable({ ...row, time_basis: 'broadcast' }), true);
  assert.equal(isPublishable({ ...row, time_basis: 'broadcast', gender: 'Por confirmar' }), false);
  assert.equal(isPublishable({ ...row, kickoff_verified: true, kickoff_source_url: 'https://www.zerozero.pt/jogo/x/1' }), true);
});

test('a Livemode stream enriches a TV guide row without making it unpublishable', () => {
  const guide = { home_team: 'Benfica', away_team: 'Porto', sport: 'Futebol', gender: 'Masculino', source: 'xmltv',
    kickoff_time: '2026-12-27T18:50:00Z', time_basis: 'broadcast', kickoff_verified: false, classification_verified: true, channels: ['SPORT TV 1'] };
  const stream = { home_team: 'Benfica', away_team: 'Porto', sport: 'Futebol', gender: 'Masculino', source: 'youtube',
    kickoff_time: '2026-12-27T19:00:00Z', channels: ['LivemodeTV'] };
  for (const matches of [[guide, stream], [stream, guide]]) {
    const [merged] = deduplicateFrontendMatches([{ date: '2026-12-27', matches }])[0].matches;
    assert.deepEqual([...merged.channels].sort(), ['LivemodeTV', 'SPORT TV 1']);
    assert.equal(isPublishable(merged), true);
  }
});
