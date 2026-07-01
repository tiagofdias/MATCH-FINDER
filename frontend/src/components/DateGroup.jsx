/**
 * DateGroup — Groups matches under localized headers.
 */
import MatchCard from './MatchCard';

function formatLabel(dateStr, lang) {
  const date = new Date(dateStr + 'T00:00:00');
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(tomorrow.getDate() + 1);

  const same = (a, b) =>
    a.getDate() === b.getDate() && a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear();

  if (same(date, today)) return lang === 'pt' ? 'Hoje' : 'Today';
  if (same(date, tomorrow)) return lang === 'pt' ? 'Amanhã' : 'Tomorrow';

  const locale = lang === 'pt' ? 'pt-PT' : 'en-US';
  const w = date.toLocaleDateString(locale, { weekday: 'long' });
  return w.charAt(0).toUpperCase() + w.slice(1);
}

function formatShort(dateStr, lang) {
  const d = new Date(dateStr + 'T00:00:00');
  const locale = lang === 'pt' ? 'pt-PT' : 'en-US';
  return d.toLocaleDateString(locale, { day: 'numeric', month: 'short' });
}

export default function DateGroup({ group, timezone, lang = 'pt', starredMatches = [], onToggleStar }) {
  const isStarredGroup = group.date === 'starred';
  const label = isStarredGroup ? (lang === 'pt' ? 'Favoritos' : 'Favorites') : formatLabel(group.date, lang);
  const short = isStarredGroup ? '' : formatShort(group.date, lang);
  const n = group.matches.length;
  const matchesText = lang === 'pt' ? (n === 1 ? 'jogo' : 'jogos') : (n === 1 ? 'match' : 'matches');

  return (
    <section 
      className={`date-group ${isStarredGroup ? 'date-group--starred' : ''}`} 
      id={isStarredGroup ? 'date-starred' : `date-${group.date}`}
    >
      <div className="date-group__header">
        <div className="date-group__header-left">
          <span className="date-group__label">{label}</span>
          {isStarredGroup && <span className="date-group__icon">⭐</span>}
          {!isStarredGroup && <span className="date-group__full-date">{short}</span>}
        </div>
        <span className="date-group__count">{n} {matchesText}</span>
      </div>
      <div className="date-group__list">
        {group.matches.map((m) => (
          <MatchCard 
            key={m.id} 
            match={m} 
            timezone={timezone} 
            lang={lang}
            isStarred={starredMatches.includes(m.id)}
            onToggleStar={onToggleStar}
          />
        ))}
      </div>
    </section>
  );
}
