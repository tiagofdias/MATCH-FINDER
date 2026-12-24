import test from 'node:test';
import assert from 'node:assert/strict';
import { articleMatchesTeams, followsInMatch, isFavoriteMatch, isFollowedArticle, isFollowedMatch, isVisibleMatch, mergePreferences, sportsToOffer, withDefaults, withScope } from '../frontend/src/utils/preferences.js';
import { loadDevicePreferences, PREFERENCES_KEY } from '../frontend/src/utils/devicePreferences.js';

test('device preferences preserve existing teams, nations and legacy saved games', () => {
  const stored = {
    [PREFERENCES_KEY]: JSON.stringify({ favoriteTeams: ['Benfica'], favoriteNations: ['Portugal'], starredMatches: [7] }),
    starred_matches: '[7,8]',
  };
  const prefs = loadDevicePreferences({ getItem: key => stored[key] || null });
  assert.deepEqual(prefs.favoriteTeams, ['Benfica']);
  assert.deepEqual(prefs.favoriteNations, ['Portugal']);
  assert.deepEqual(prefs.starredMatches, [7, 8]);
});
test('broken legacy storage does not discard current device favourites', () => {
  const prefs = loadDevicePreferences({ getItem: key => key === PREFERENCES_KEY ? JSON.stringify({ favoriteTeams: ['Benfica'] }) : '{broken' });
  assert.deepEqual(prefs.favoriteTeams, ['Benfica']);
  assert.deepEqual(prefs.starredMatches, []);
  assert.deepEqual(loadDevicePreferences({ getItem: () => { throw new Error('unavailable'); } }), withDefaults(null));
});

test('favorite fixtures require a selected team, respecting accents and full names', () => {
  assert.ok(isFavoriteMatch({home_team:'Vitória SC',away_team:'Benfica'}, ['Vitoria SC']));
  assert.ok(!isFavoriteMatch({home_team:'Sporting Braga',away_team:'Porto B'}, ['Sporting', 'FC Porto']));
});
test('news personalization never falls back to unrelated news', () => {
  assert.ok(!articleMatchesTeams({title:'Benfica vence'}, []));
  assert.ok(articleMatchesTeams({title:'Benfica vence'}, ['Benfica']));
  assert.ok(!articleMatchesTeams({title:'Sporting de Braga vence'}, ['Sporting']));
  assert.ok(articleMatchesTeams({title:'Sporting vence o Benfica'}, ['Sporting']));
});
test('a game is followed by club, by national team, or starred on its own', () => {
  const prefs = withDefaults({ favoriteTeams: ['Benfica'], favoriteNations: ['Portugal'], starredMatches: [7] });
  assert.ok(isFollowedMatch({ id: 1, home_team: 'Benfica', away_team: 'Porto' }, prefs));
  assert.ok(isFollowedMatch({ id: 2, home_team: 'Itália', away_team: 'Portugal', squad: 'Sub-20' }, prefs));
  assert.ok(isFollowedMatch({ id: 7, home_team: 'Ajax', away_team: 'PSV' }, prefs));
  assert.ok(!isFollowedMatch({ id: 3, home_team: 'Ajax', away_team: 'PSV' }, prefs));
});
test('signing in merges device and account choices without duplicates', () => {
  const merged = mergePreferences({ favoriteTeams: ['Benfica'], starredMatches: [1] }, { favoriteTeams: ['Benfica', 'Sporting'], favoriteNations: ['Portugal'] });
  assert.deepEqual(merged.favoriteTeams, ['Benfica', 'Sporting']);
  assert.deepEqual(merged.favoriteNations, ['Portugal']);
  assert.deepEqual(merged.starredMatches, [1]);
  assert.deepEqual(withDefaults(null).favoriteNations, []);
});
test('hidden competitions and sports apply even to favorite teams', () => {
  const match = {sport:'Andebol',competition:'Liga'};
  assert.ok(!isVisibleMatch(match,{hiddenSports:['Andebol'],hiddenCompetitions:[]}));
  assert.ok(!isVisibleMatch(match,{hiddenSports:[],hiddenCompetitions:['Liga']}));
  assert.ok(isVisibleMatch(match,{hiddenSports:[],hiddenCompetitions:[]}));
});
test('a club can be followed for only some of its teams', () => {
  const football = { id: 1, home_team: 'Benfica', away_team: 'Sporting', sport: 'Futebol', gender: 'Masculino', squad: null };
  const all = withDefaults({ favoriteTeams: ['Benfica'] });
  const senior = withScope(all, 'Benfica', { sports: ['Futebol'], gender: 'Masculino', level: 'senior' });
  const others = [{ ...football, sport: 'Basquetebol' }, { ...football, gender: 'Feminino' }, { ...football, squad: 'Sub-19' }];
  assert.ok([football, ...others].every(m => isFollowedMatch(m, all)));
  assert.ok(isFollowedMatch(football, senior));
  assert.ok(others.every(m => !isFollowedMatch(m, senior)));
  // The choice is Benfica's alone, and the game still counts for a club followed whole.
  assert.ok(isFollowedMatch(others[0], { ...senior, favoriteTeams: ['Benfica', 'Sporting'] }));
  assert.ok(!followsInMatch('Benfica', others[0], senior));
});
test('a choice of teams is saved, repaired and removed', () => {
  const saved = withScope(withDefaults({ favoriteTeams: ['Vitória SC'] }), 'Vitória SC', { sports: ['Futsal'], gender: null, level: 'youth' });
  assert.deepEqual(withDefaults(JSON.parse(JSON.stringify(saved))), saved);
  assert.deepEqual(withDefaults({ teamScopes: { benfica: { sports: 'x', gender: 1 }, porto: null } }).teamScopes, {});
  assert.deepEqual(withScope(saved, 'Vitoria SC', { sports: [], gender: null, level: null }).teamScopes, {});
});
test('news follows the same choice', () => {
  const prefs = withScope(withDefaults({ favoriteTeams: ['Benfica'] }), 'Benfica', { sports: ['Futebol'], gender: 'Masculino', level: 'senior' });
  assert.ok(isFollowedArticle({ title: 'Benfica vence', sport: 'Futebol' }, prefs));
  for (const a of [{ title: 'Benfica vence', sport: 'Basquetebol' }, { title: 'Benfica: equipa feminina vence', sport: 'Futebol' }, { title: 'Sub-19 do Benfica empatam', sport: 'Futebol' }]) assert.ok(!isFollowedArticle(a, prefs));
});
test('single-sport teams are not offered other sports', () => {
  const prefs = withDefaults(null);
  assert.deepEqual(sportsToOffer('La Lakers', [{ home_team: 'La Lakers', away_team: 'X', sport: 'Basquetebol', competition: 'Basquetebol - NBA' }], prefs), []);
  assert.ok(sportsToOffer('Benfica', [], prefs).includes('Futsal'));
});
