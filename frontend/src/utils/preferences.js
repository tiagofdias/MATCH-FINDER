export const emptyPreferences = { favoriteTeams: [], hiddenSports: [], hiddenCompetitions: [] };
export function fold(text = '') {
  return text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}
// Exact team selections avoid confusing Sporting with Sporting Braga, for example.
export function isFavoriteMatch(match, teams) {
  return teams.some(team => fold(team) === fold(match.home_team) || fold(team) === fold(match.away_team));
}
export function isVisibleMatch(match, preferences) {
  return !preferences.hiddenSports.includes(match.sport) && !preferences.hiddenCompetitions.includes(match.competition);
}
const aliases = {
  benfica: ['benfica', 'slb'],
  sporting: ['sporting cp', 'sporting clube de portugal'],
  'fc porto': ['fc porto', 'futebol clube do porto'],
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
