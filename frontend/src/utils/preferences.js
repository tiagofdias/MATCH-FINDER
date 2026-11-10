/**
 * What a person follows. Stored on the device and, when signed in, in their account.
 *   favoriteTeams    clubs, exact names as they appear in the guide
 *   favoriteNations  national teams ("Portugal"), which also covers youth sides
 *   starredMatches   individual games saved with the star
 */
export const emptyPreferences = {
  favoriteTeams: [], favoriteNations: [], starredMatches: [], hiddenSports: [], hiddenCompetitions: [],
};

export function withDefaults(prefs) {
  const out = { ...emptyPreferences };
  for (const key of Object.keys(emptyPreferences)) {
    if (Array.isArray(prefs?.[key])) out[key] = [...new Set(prefs[key])];
  }
  return out;
}

/** Union of two preference sets: used when a device's choices meet an account's. */
export function mergePreferences(a, b) {
  const out = {};
  for (const key of Object.keys(emptyPreferences)) out[key] = [...new Set([...(a?.[key] || []), ...(b?.[key] || [])])];
  return out;
}

export function fold(text = '') {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// Exact team selections avoid confusing Sporting with Sporting Braga, for example.
export function isFavoriteMatch(match, teams) {
  return teams.some(team => fold(team) === fold(match.home_team) || fold(team) === fold(match.away_team));
}

/** Followed by team, by nation, or starred individually. */
export function isFollowedMatch(match, prefs) {
  return prefs.starredMatches.includes(match.id)
    || isFavoriteMatch(match, prefs.favoriteTeams)
    || isFavoriteMatch(match, prefs.favoriteNations);
}

export function isVisibleMatch(match, preferences) {
  return !(preferences.hiddenSports || []).includes(match.sport) && !(preferences.hiddenCompetitions || []).includes(match.competition);
}

const aliases = {
  benfica: ['benfica', 'slb'],
  sporting: ['sporting cp', 'sporting clube de portugal'],
  'fc porto': ['fc porto', 'futebol clube do porto'],
  portugal: ['portugal', 'selecao nacional', 'selecao portuguesa'],
};

export function articleMatchesTeams(article, teams) {
  const text = ` ${fold(`${article.title || ''} ${article.snippet || ''}`)} `;
  return teams.some(team => {
    const key = fold(team);
    if (key === 'sporting') {
      // Braga and other names containing Sporting must not become Lisbon stories.
      return /\bsporting\b(?!\s+(?:(?:de|da|do)\s+)?(?:braga|gijon|charleroi|kansas|covilha|espinho|tomar|horta|farense|ideal|guadalupe|viana))/.test(text);
    }
    return [key, ...(aliases[key] || [])].some(name => text.includes(` ${name} `));
  });
}
