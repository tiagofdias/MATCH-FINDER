/**
 * MatchList — renders match sections (live / by day / favourites).
 * Each section is a chunk (Miller's Law) with a clear heading (Proximity).
 */
import MatchCard from './MatchCard';

function sameDay(a, b) {
  return (
    a.getFullYear() === b.getFullYear() &&
    a.getMonth() === b.getMonth() &&
    a.getDate() === b.getDate()
  );
}

function friendlyDate(dateStr, lang) {
  const date = new Date(dateStr + 'T00:00:00');
  const today = new Date();
  const tomorrow = new Date(today);
  tomorrow.setDate(today.getDate() + 1);
  if (sameDay(date, today)) return lang === 'pt' ? 'Hoje' : 'Today';
  if (sameDay(date, tomorrow)) return lang === 'pt' ? 'Amanhã' : 'Tomorrow';
  let w = date.toLocaleDateString(lang === 'pt' ? 'pt-PT' : 'en-US', { weekday: 'long' });
  w = w.replace(/-feira/gi, '');
  return w.charAt(0).toUpperCase() + w.slice(1);
}

function shortDate(dateStr, lang) {
  const d = new Date(dateStr + 'T00:00:00');
  return d.toLocaleDateString(lang === 'pt' ? 'pt-PT' : 'en-US', { day: 'numeric', month: 'short' });
}

export default function MatchList({ groups, timezone, lang = 'pt', starred = [], onToggleStar, hideDateHeaders = false }) {
  return groups.map((group) => {
    const isLive = group.kind === 'live';
    const isFav = group.kind === 'fav';
    const title = isFav
      ? lang === 'pt'
        ? 'Favoritos'
        : 'Favourites'
      : friendlyDate(group.date, lang);
    const n = group.matches.length;
    const word = lang === 'pt' ? (n === 1 ? 'jogo' : 'jogos') : n === 1 ? 'match' : 'matches';

    const showHeader = !hideDateHeaders || isLive;

    return (
      <section
        key={group.key}
        className={`mf-section ${isLive ? 'mf-section--live' : ''} ${isFav ? 'mf-section--fav' : ''}`}
        aria-label={`${isLive ? (lang === 'pt' ? 'Ao vivo' : 'Live') : title}, ${n} ${word}`}
      >
        {showHeader && (
          <div className="mf-section__header">
          {isLive ? (
            <span className="mf-section__pill">
              <span className="mf-live__dot" aria-hidden="true" />
              {lang === 'pt' ? 'AO VIVO' : 'LIVE'}
            </span>
          ) : (
            <>
              <span className="mf-section__title">{title}</span>
              {!isFav && <span className="mf-section__date">{shortDate(group.date, lang)}</span>}
            </>
          )}
          <span className="mf-section__count">
            {n} {word}
          </span>
        </div>
        )}
        <div className="mf-list">
          {group.matches.map((m) => (
            <MatchCard
              key={m.id}
              match={m}
              timezone={timezone}
              lang={lang}
              isStarred={starred.includes(m.id)}
              onToggleStar={onToggleStar}
              hideLiveBadge={isLive}
            />
          ))}
        </div>
      </section>
    );
  });
}
