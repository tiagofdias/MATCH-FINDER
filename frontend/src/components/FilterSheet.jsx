/**
 * FilterSheet — slide-up filter picker for phones (big tap targets).
 */
import { useEffect, useState } from 'react';
import { translateCompetition, getCompetitionCountry, translateCountry, getCountryFlag } from '../utils/translate';

export default function FilterSheet({
  isOpen,
  onClose,
  active,
  onSelect,
  total,
  canalAbertoCount,
  competitions = [],
  counts = {},
  lang = 'pt',
}) {
  const [animate, setAnimate] = useState(false);

  const grouped = {};
  for (const c of competitions) {
    const country = getCompetitionCountry(c);
    if (!grouped[country]) {
      grouped[country] = [];
    }
    grouped[country].push(c);
  }

  const COUNTRY_ORDER = ["Portugal", "Europa", "Internacional"];
  const sortedCountries = Object.keys(grouped).sort((a, b) => {
    const indexA = COUNTRY_ORDER.indexOf(a);
    const indexB = COUNTRY_ORDER.indexOf(b);
    if (indexA !== -1 && indexB !== -1) return indexA - indexB;
    if (indexA !== -1) return -1;
    if (indexB !== -1) return 1;
    return a.localeCompare(b);
  });

  useEffect(() => {
    if (isOpen) {
      const t = setTimeout(() => setAnimate(true), 20);
      return () => clearTimeout(t);
    }
    setAnimate(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const close = () => {
    setAnimate(false);
    setTimeout(onClose, 260);
  };
  const select = (filter) => {
    onSelect(filter);
    close();
  };

  const allText = lang === 'pt' ? 'Todos' : 'All';
  const openText = lang === 'pt' ? 'Canal Aberto' : 'Free-to-Air';
  const titleText = lang === 'pt' ? 'Filtros' : 'Filters';
  const categoriesText = lang === 'pt' ? 'Categorias' : 'Categories';
  const competitionsText = lang === 'pt' ? 'Competições' : 'Competitions';
  const closeText = lang === 'pt' ? 'Fechar' : 'Close';

  return (
    <div
      className={`mf-sheet-overlay ${animate ? 'mf-sheet-overlay--active' : ''}`}
      onClick={close}
    >
      <div
        className={`mf-sheet ${animate ? 'mf-sheet--active' : ''}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={titleText}
      >
        <div className="mf-sheet__handle" />

        <div className="mf-sheet__header">
          <h2 className="mf-sheet__title">{titleText}</h2>
          <button className="mf-sheet__close" onClick={close} aria-label={closeText}>
            ✕
          </button>
        </div>

        <div className="mf-sheet__body">
          <div>
            <div className="mf-sheet__group-title">{categoriesText}</div>
            <div className="mf-sheet__grid">
              <button
                className={`mf-sheet__card ${!active ? 'mf-sheet__card--active' : ''}`}
                onClick={() => select(null)}
                aria-pressed={!active}
              >
                <span className="mf-sheet__card-label">{allText}</span>
                <span className="mf-sheet__card-count">{total}</span>
              </button>

              {canalAbertoCount > 0 && (
                <button
                  className={`mf-sheet__card ${active === 'CanalAberto' ? 'mf-sheet__card--active' : ''}`}
                  onClick={() => select('CanalAberto')}
                  aria-pressed={active === 'CanalAberto'}
                >
                  <span className="mf-sheet__card-label">{openText}</span>
                  <span className="mf-sheet__card-count">{canalAbertoCount}</span>
                </button>
              )}
            </div>
          </div>

          {competitions.length > 0 && (
            <div>
              <div className="mf-sheet__group-title">{competitionsText}</div>
              {sortedCountries.map((country) => {
                const countryComps = grouped[country];
                return (
                  <div key={country} className="mf-sheet__country-section">
                    <div className="mf-sheet__country-header">
                      <span className="mf-sheet__country-name">{translateCountry(country, lang)}</span>
                    </div>
                    <div className="mf-sheet__grid">
                      {countryComps.map((c) => (
                        <button
                          key={c}
                          className={`mf-sheet__card ${active === c ? 'mf-sheet__card--active' : ''}`}
                          onClick={() => select(c)}
                          aria-pressed={active === c}
                        >
                          <span className="mf-sheet__card-label">{translateCompetition(c, lang)}</span>
                          <span className="mf-sheet__card-count">{counts[c] || 0}</span>
                        </button>
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
