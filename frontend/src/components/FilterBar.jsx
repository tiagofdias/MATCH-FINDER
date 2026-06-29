/**
 * FilterBar — Competition pills and Canal Aberto filter.
 */
import { translateCompetition } from '../utils/translate';

const PAID = ['BENFICA TV', 'BTV', 'DAZN'];

export function isChannelCanalAberto(ch) {
  const u = ch.toUpperCase().trim();
  if (u === 'SPORT TV+') return true;
  if (u.startsWith('SPORT TV')) return false;
  for (const p of PAID) if (u.includes(p)) return false;
  return true;
}

export default function FilterBar({
  activeChannel,
  onChannelFilter,
  matchCount,
  canalAbertoCount,
  competitions = [],
  competitionCounts = {},
  lang = 'pt',
}) {
  const allText = lang === 'pt' ? 'Todos' : 'All';
  const openText = lang === 'pt' ? 'Canal Aberto' : 'Free-to-Air';

  return (
    <div className="filter-bar" id="filter-bar">
      <button
        className={`filter-btn${!activeChannel ? ' filter-btn--active' : ''}`}
        onClick={() => onChannelFilter(null)}
      >
        {allText} <span className="filter-btn__count">{matchCount}</span>
      </button>

      {canalAbertoCount > 0 && (
        <button
          className={`filter-btn${activeChannel === 'CanalAberto' ? ' filter-btn--active' : ''}`}
          onClick={() => onChannelFilter('CanalAberto')}
        >
          {openText} <span className="filter-btn__count">{canalAbertoCount}</span>
        </button>
      )}

      {competitions.map((c) => (
        <button
          key={c}
          className={`filter-btn${activeChannel === c ? ' filter-btn--active' : ''}`}
          onClick={() => onChannelFilter(c)}
        >
          {translateCompetition(c, lang)} <span className="filter-btn__count">{competitionCounts[c] || 0}</span>
        </button>
      ))}
    </div>
  );
}
