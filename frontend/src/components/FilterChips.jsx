/**
 * FilterChips — competition + free-to-air filters (desktop).
 */
import { translateCompetition } from '../utils/translate';

export default function FilterChips({
  active,
  onSelect,
  total,
  canalAbertoCount,
  competitions = [],
  counts = {},
  lang = 'pt',
}) {
  const allText = lang === 'pt' ? 'Todos' : 'All';
  const openText = lang === 'pt' ? 'Canal Aberto' : 'Free-to-Air';

  return (
    <div className="mf-chips" role="group" aria-label={lang === 'pt' ? 'Filtrar por competição' : 'Filter by competition'}>
      <button
        className={`mf-chip ${!active ? 'mf-chip--active' : ''}`}
        onClick={() => onSelect(null)}
        aria-pressed={!active}
      >
        {allText} <span className="mf-chip__count">{total}</span>
      </button>

      {canalAbertoCount > 0 && (
        <button
          className={`mf-chip mf-chip--open ${active === 'CanalAberto' ? 'mf-chip--active' : ''}`}
          onClick={() => onSelect('CanalAberto')}
          aria-pressed={active === 'CanalAberto'}
        >
          {openText} <span className="mf-chip__count">{canalAbertoCount}</span>
        </button>
      )}

      {competitions.map((c) => (
        <button
          key={c}
          className={`mf-chip ${active === c ? 'mf-chip--active' : ''}`}
          onClick={() => onSelect(c)}
          aria-pressed={active === c}
        >
          {translateCompetition(c, lang)} <span className="mf-chip__count">{counts[c] || 0}</span>
        </button>
      ))}
    </div>
  );
}
