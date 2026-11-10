import test from 'node:test';
import assert from 'node:assert/strict';
import { articleMatchesTeams, isFavoriteMatch, isFollowedMatch, isVisibleMatch, mergePreferences, withDefaults } from '../frontend/src/utils/preferences.js';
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
