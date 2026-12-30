import test from 'node:test';
import assert from 'node:assert/strict';
import { filterMatches } from '../frontend/src/utils/matchFilters.js';
import { isFollowedMatch, withDefaults } from '../frontend/src/utils/preferences.js';
import { competitionColor, matchDetail } from '../frontend/src/utils/sports.js';
import { guideDays } from '../frontend/src/utils/guideDays.js';
import { deduplicateFrontendMatches } from '../frontend/src/utils/matchUtils.js';

const fixtures = [
  { id: 1, home_team: 'Benfica', away_team: 'Porto', sport: 'Futebol', competition: 'Liga Portugal', channels: ['BTV'] },
  { id: 2, home_team: 'Benfica', away_team: 'Sporting', sport: 'Futsal', competition: 'Liga Placard', channels: ['RTP 2'] },
  { id: 3, home_team: 'Benfica', away_team: 'Braga', sport: 'Futebol', competition: 'Taça de Portugal', channels: ['RTP 1'] },
  { id: 4, home_team: 'Ajax', away_team: 'PSV', sport: 'Futebol', competition: 'Eredivisie', channels: ['DAZN'] },
];
test('Benfica favourites can show only football without including unrelated fixtures', () => {
  const prefs = withDefaults({ favoriteTeams: ['Benfica'] });
  const followed = fixtures.filter(m => isFollowedMatch(m, prefs));
  assert.deepEqual(filterMatches(followed, { sport: 'Futebol' }).map(m => m.id), [1, 3]);
  assert.equal(filterMatches(followed).length, 3);
});
test('sport, competition, broadcast and query filters intersect', () => {
  assert.deepEqual(filterMatches(fixtures, { sport: 'Futebol', channelMode: 'free', query: 'Benfica', competition: 'Taça de Portugal' }).map(m => m.id), [3]);
  assert.deepEqual(filterMatches(fixtures, { sport: 'Futsal', competition: 'Liga Portugal' }), []);
  assert.equal(filterMatches(fixtures, { query: '   ' }).length, 4);
});
test('competition colours remain consistent and separate common leagues', () => {
  assert.equal(competitionColor('Liga Portugal'), competitionColor('Liga Portugal'));
  assert.notEqual(competitionColor('Liga Portugal'), competitionColor('Liga Placard'));
  assert.match(competitionColor(), /^#[a-f0-9]{6}$/i);
});

test('calendar starts today and keeps empty days in seven-day pages', () => {
  const days = guideDays('2026-11-10', { '2026-11-10': 3, '2026-11-19': 2 });
  assert.equal(days.length, 14);
  assert.equal(days[0].key, '2026-11-10');
  assert.equal(days[6].key, '2026-11-16');
  assert.equal(days[7].key, '2026-11-17');
  assert.equal(days[1].count, 0);
  assert.equal(days[9].count, 2);
  assert.equal(guideDays('2026-11-10', {}).length, 7);
});
test('calendar pages cross month and year boundaries without gaps', () => {
  const days = guideDays('2026-12-29', { '2027-01-08': 1 });
  assert.equal(days[3].key, '2027-01-01');
  assert.equal(days[7].key, '2027-01-05');
  assert.equal(days[10].count, 1);
});
test('a pay broadcaster showing one game for free counts as free for that game only', () => {
  const offer = { free_channels: { 'DAZN App': { account: true } } };
  const games = [{ ...fixtures[3], channels: ['DAZN 1', 'DAZN App'], ...offer }, { ...fixtures[3], id: 5 }];
  assert.deepEqual(filterMatches(games, { channelMode: 'free' }).map(m => m.id), [4]);
  const row = { ...games[0], kickoff_time: '2026-12-26T15:00:00Z' };
  const [group] = deduplicateFrontendMatches([{ date: '2026-12-26', matches: [{ ...row, free_channels: undefined, channels: ['DAZN 1'] }, row] }]);
  assert.deepEqual(group.matches[0].free_channels, offer.free_channels);
});

test('the short list says which team of the club plays', () => {
  const game = { sport: 'Futebol', gender: 'Feminino', squad: null, competition: 'Camp. Nac.' };
  assert.equal(matchDetail(game, 'pt'), 'Futebol feminino, Camp. Nac.');
  assert.equal(matchDetail({ ...game, sport: 'Basquetebol', gender: 'Masculino', squad: 'Sub-19', competition: 'Basquetebol - Liga Betclic' }, 'pt'), 'Basquetebol masculino, Sub-19, Liga Betclic');
  assert.match(matchDetail(game, 'en'), /^Women's football, /);
  assert.equal(matchDetail({ ...game, gender: 'Masculino', competition: null }, 'en'), "Men's football");
});
