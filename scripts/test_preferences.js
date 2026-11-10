import test from 'node:test';
import assert from 'node:assert/strict';
import { articleMatchesTeams, isFavoriteMatch, isVisibleMatch } from '../frontend/src/utils/preferences.js';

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
test('hidden competitions and sports apply even to favorite teams', () => {
  const match = {sport:'Andebol',competition:'Liga'};
  assert.ok(!isVisibleMatch(match,{hiddenSports:['Andebol'],hiddenCompetitions:[]}));
  assert.ok(!isVisibleMatch(match,{hiddenSports:[],hiddenCompetitions:['Liga']}));
  assert.ok(isVisibleMatch(match,{hiddenSports:[],hiddenCompetitions:[]}));
});
