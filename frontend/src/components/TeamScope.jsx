/** Which parts of a followed team to show: sports, men or women, seniors or youth. "All" clears a row. */
import { sportLabel } from '../utils/translate';
import { scopeOf, sportsToOffer, wholeClub } from '../utils/preferences';

const GENDERS = [['Masculino', 'Masculinas', "Men's"], ['Feminino', 'Femininas', "Women's"]];
const LEVELS = [['senior', 'Seniores', 'Senior'], ['youth', 'Formação', 'Youth']];

/** "Futebol, masculinas, seniores", or "Todas as equipas" when nothing was narrowed. */
export function scopeText(scope, lang) {
  const word = (list, id) => { const row = list.find(r => r[0] === id); return row && row[lang === 'pt' ? 1 : 2]; };
  const parts = [...scope.sports.map(s => sportLabel(s, lang)), word(GENDERS, scope.gender), word(LEVELS, scope.level)].filter(Boolean);
  const text = parts.join(', ').toLowerCase();
  return text ? text[0].toUpperCase() + text.slice(1) : (lang === 'pt' ? 'Todas as equipas' : 'All teams');
}

export default function TeamScope({ team, matches, preferences, onScope, lang }) {
  const pt = lang === 'pt';
  const scope = scopeOf(team, preferences);
  const sports = sportsToOffer(team, matches, preferences);
  const set = change => onScope(team, { ...scope, ...change });
  if (!sports.length) return <p className="muted scope">{pt ? 'Esta equipa só tem uma modalidade.' : 'This team plays a single sport.'}</p>;
  const toggleSport = s => set({ sports: scope.sports.includes(s) ? scope.sports.filter(x => x !== s) : [...scope.sports, s] });
  const choice = (key, on, label, onClick) => <button key={key} type="button" className="btn" aria-pressed={on} onClick={onClick}>{label}</button>;
  const row = (title, all, isAll, clear, options) => <div role="group" aria-label={title}>
    <p className="scope__title">{title}</p>
    <div className="scope__row">{choice('all', isAll, all, clear)}{options}</div>
  </div>;
  return (
    <div className="scope">
      {row(pt ? 'Modalidades' : 'Sports', pt ? 'Todas' : 'All', !scope.sports.length, () => set({ sports: wholeClub.sports }),
        sports.map(s => choice(s, scope.sports.includes(s), sportLabel(s, lang), () => toggleSport(s))))}
      {row(pt ? 'Equipas' : 'Teams', pt ? 'Todas' : 'All', !scope.gender, () => set({ gender: null }),
        GENDERS.map(([id, a, b]) => choice(id, scope.gender === id, pt ? a : b, () => set({ gender: id }))))}
      {row(pt ? 'Escalões' : 'Age groups', pt ? 'Todos' : 'All', !scope.level, () => set({ level: null }),
        LEVELS.map(([id, a, b]) => choice(id, scope.level === id, pt ? a : b, () => set({ level: id }))))}
    </div>
  );
}
