/**
 * What a person follows. Stored on this device.
 *   favoriteTeams    clubs, exact names as they appear in the guide
 *   favoriteNations  national teams ("Portugal"), which also covers youth sides
 *   teamScopes       by folded team name, the sports, gender and age group followed (none = all)
 *   starredMatches   individually saved games retained from older versions
 */
export const emptyPreferences = {
  favoriteTeams: [], favoriteNations: [], starredMatches: [], hiddenSports: [], hiddenCompetitions: [], teamScopes: {},
};

/** The parts of a club someone follows; an empty choice means everything. */
export const wholeClub = { sports: [], gender: null, level: null };

function readScopes(saved) {
  const out = {};
  if (!saved || typeof saved !== 'object' || Array.isArray(saved)) return out;
  for (const [team, s] of Object.entries(saved)) {
    const scope = {
      sports: Array.isArray(s?.sports) ? s.sports.filter(x => typeof x === 'string') : [],
      gender: ['Masculino', 'Feminino'].includes(s?.gender) ? s.gender : null,
      level: ['senior', 'youth'].includes(s?.level) ? s.level : null,
    };
    if (scope.sports.length || scope.gender || scope.level) out[team] = scope;
  }
  return out;
}

export function withDefaults(prefs) {
  const out = { ...emptyPreferences };
  for (const key of Object.keys(emptyPreferences)) {
    if (Array.isArray(prefs?.[key])) out[key] = [...new Set(prefs[key])];
  }
  out.teamScopes = readScopes(prefs?.teamScopes);
  return out;
}

/** Union of two preference sets: used when a device's choices meet an account's. */
export function mergePreferences(a, b) {
  const out = {};
  for (const key of Object.keys(emptyPreferences)) {
    if (key !== 'teamScopes') out[key] = [...new Set([...(a?.[key] || []), ...(b?.[key] || [])])];
  }
  out.teamScopes = readScopes({ ...a?.teamScopes, ...b?.teamScopes });
  return out;
}

export function fold(text = '') {
  return text.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// Exact team selections avoid confusing Sporting with Sporting Braga, for example.
export function isFavoriteMatch(match, teams) {
  return teams.some(team => fold(team) === fold(match.home_team) || fold(team) === fold(match.away_team));
}

export const scopeOf = (team, prefs) => prefs.teamScopes?.[fold(team)] || wholeClub;

/** A new preferences object with this team's choice; an empty choice is not stored. */
export function withScope(prefs, team, scope) {
  return { ...prefs, teamScopes: readScopes({ ...prefs.teamScopes, [fold(team)]: scope }) };
}

// The guide says "Hóquei" where the news says "Hóquei em Patins".
const sportKey = sport => (sport === 'Hóquei em Patins' ? 'Hóquei' : sport);
const inSports = (sport, scope) => !scope.sports.length || scope.sports.includes(sportKey(sport));

/** This team is followed, and this game is one of the parts of the club that were chosen. */
export function followsInMatch(team, match, prefs) {
  const scope = scopeOf(team, prefs);
  return [...prefs.favoriteTeams, ...prefs.favoriteNations].some(name => fold(name) === fold(team))
    && inSports(match.sport, scope)
    && (!scope.gender || (scope.gender === 'Feminino') === (match.gender === 'Feminino'))
    && (!scope.level || (scope.level === 'youth') === Boolean(match.squad));
}

/** Followed by team, by nation, or starred individually. */
export function isFollowedMatch(match, prefs) {
  return prefs.starredMatches.includes(match.id)
    || followsInMatch(match.home_team, match, prefs) || followsInMatch(match.away_team, match, prefs);
}

const CLUB_SPORTS = ['Futebol', 'Futsal', 'Basquetebol', 'Andebol', 'Voleibol', 'Hóquei'];

/** The sports to offer for a team, or none when it has a single team, as in the NBA. */
export function sportsToOffer(team, matches, prefs) {
  const games = matches.filter(m => isFavoriteMatch(m, [team]));
  const known = [...new Set(games.map(m => sportKey(m.sport)))];
  if (games.length && games.every(m => /\b(NBA|NFL|NHL)\b/.test(m.competition || ''))) return [];
  return [...new Set([...CLUB_SPORTS, ...known, ...scopeOf(team, prefs).sports])];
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

const WOMEN = /\bfeminin[oa]s?\b/;
const YOUTH = /\b(?:sub|u) ?(?:1\d|2[0-3])\b|\b(?:juniores|juvenis|iniciados|liga revelacao|youth league)\b/;

/** News about the followed teams, within the chosen sports. Gender and age count when the story names them. */
export function isFollowedArticle(article, prefs) {
  const text = fold(`${article.title || ''} ${article.snippet || ''}`);
  return [...prefs.favoriteTeams, ...prefs.favoriteNations].some(team => {
    const scope = scopeOf(team, prefs);
    return articleMatchesTeams(article, [team]) && inSports(article.sport, scope)
      && (!scope.gender || (scope.gender === 'Feminino') === WOMEN.test(text))
      && (!scope.level || (scope.level === 'youth') === YOUTH.test(text));
  });
}
