import Icon from './Icon';
/**
 * Sidebar — desktop-only left navigation (hidden on mobile via CSS).
 * Contains brand, search launcher, view switch (Jogos/Favoritos),
 * the gender toggle + vertical sport list, and footer actions.
 */
import { useState, useEffect } from 'react';
import { SPORT_ICONS } from './SportTabs';
import { sportLabel, translateCompetition, getCompetitionCountry, translateCountry, getCountryFlag } from '../utils/translate';
import { COUNTRY_META, SUBCATEGORY_META } from '../utils/newspaperConstants';
import GenderToggle from './GenderToggle';

export default function Sidebar({
  lang,
  onOpenLang,
  onOpenSearch,
  searchQuery,
  onSearchChange,
  view,
  onView,
  favTotal,
  liveCount,
  availableGenders,
  activeGender,
  onSelectGender,
  sports,
  activeSport,
  onSelectSport,
  isDev,
  onRefresh,
  refreshing,
  // Subcategories (competitions) props
  activeCompetition,
  onSelectCompetition,
  competitions = [],
  competitionCounts = {},
  canalAbertoCount = 0,
  sportMatchesCount = 0,
  activeNewspaper = 'a-bola',
  onSelectNewspaper = () => {},
  activeNewspaperCountry = 'all',
  onSelectNewspaperCountry = () => {},
  activeNewspaperCategory = 'all',
  onSelectNewspaperCategory = () => {},
  availableNewspapers = [],
  availableNewspaperCountries = [],
  activeNewsSource = 'all',
  onSelectNewsSource = () => {},
  availableNewsSources = [],
}) {
  const [expandedCountries, setExpandedCountries] = useState({});
  const [expandedNewspaperCountries, setExpandedNewspaperCountries] = useState({ PT: true });

  useEffect(() => {
    if (activeCompetition) {
      const country = getCompetitionCountry(activeCompetition);
      if (country) {
        setExpandedCountries((prev) => ({ ...prev, [country]: true }));
      }
    }
  }, [activeCompetition]);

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

  const toggleCountry = (country) => {
    setExpandedCountries((prev) => ({
      ...prev,
      [country]: !prev[country],
    }));
  };
  return (
    <aside className="mf-sidebar" aria-label={lang === 'pt' ? 'Navegação' : 'Navigation'}>
      <div className="mf-sidebar__brand">
        <span className="mf-sidebar__logo" aria-hidden="true"><Icon name="ball" /></span>
        <span className="mf-sidebar__brand-text">
          <span className="mf-sidebar__name">MATCH FINDER</span>
          <span className="mf-sidebar__tag">{lang === 'pt' ? 'Onde dá a bola' : 'Where to watch'}</span>
        </span>
      </div>

      <div className="mf-sidebar__search-wrapper">
        <span className="mf-sidebar__search-icon" aria-hidden="true"><Icon name="search" /></span>
        <input
          id="sidebar-search-input"
          type="text"
          className="mf-sidebar__search-input"
          placeholder={lang === 'pt' ? 'Procurar…' : 'Search…'}
          value={searchQuery}
          onChange={(e) => onSearchChange(e.target.value)}
          aria-label={lang === 'pt' ? 'Procurar jogos' : 'Search matches'}
        />
        {searchQuery && (
          <button
            type="button"
            className="mf-sidebar__search-clear"
            onClick={() => onSearchChange('')}
            aria-label={lang === 'pt' ? 'Limpar pesquisa' : 'Clear search'}
          >
            ✕
          </button>
        )}
        {!searchQuery && (
          <span className="mf-sidebar__kbd" aria-hidden="true">⌘K</span>
        )}
      </div>

      <nav className="mf-sidebar__views" aria-label={lang === 'pt' ? 'Vista' : 'View'}>
        <button
          type="button"
          className={`mf-sidebar__view ${view === 'matches' ? 'mf-sidebar__view--active' : ''}`}
          onClick={() => onView('matches')}
          aria-current={view === 'matches' ? 'page' : undefined}
        >
          <span className="mf-sidebar__view-icon" aria-hidden="true"><Icon name="play" /></span>
          {lang === 'pt' ? 'Jogos' : 'Matches'}
          {liveCount > 0 && <span className="mf-sidebar__badge mf-sidebar__badge--live">{liveCount}</span>}
        </button>
        <button
          type="button"
          className={`mf-sidebar__view ${view === 'newspapers' ? 'mf-sidebar__view--active' : ''}`}
          onClick={() => onView('newspapers')}
          aria-current={view === 'newspapers' ? 'page' : undefined}
        >
          <span className="mf-sidebar__view-icon" aria-hidden="true"><Icon name="news" /></span>
          {lang === 'pt' ? 'Jornais' : 'Newspapers'}
        </button>
        <button
          type="button"
          className={`mf-sidebar__view ${view === 'news' ? 'mf-sidebar__view--active' : ''}`}
          onClick={() => onView('news')}
          aria-current={view === 'news' ? 'page' : undefined}
        >
          <span className="mf-sidebar__view-icon" aria-hidden="true"><Icon name="news" /></span>
          {lang === 'pt' ? 'Notícias' : 'News'}
        </button>
        <button
          type="button"
          className={`mf-sidebar__view ${view === 'favourites' ? 'mf-sidebar__view--active' : ''}`}
          onClick={() => onView('favourites')}
          aria-current={view === 'favourites' ? 'page' : undefined}
        >
          <span className="mf-sidebar__view-icon" aria-hidden="true"><Icon name="star" /></span>
          {lang === 'pt' ? 'Favoritos' : 'Favourites'}
          {favTotal > 0 && <span className="mf-sidebar__badge">{favTotal}</span>}
        </button>
      </nav>

      {view === 'matches' && (
        <div className="mf-sidebar__section">
          <div className="mf-sidebar__section-title">{lang === 'pt' ? 'Desportos' : 'Sports'}</div>
          <GenderToggle
            genders={availableGenders}
            active={activeGender}
            onSelect={onSelectGender}
            lang={lang}
          />
          <div className="mf-sidebar__sports">
            {sports.length === 0 ? (
              <p className="mf-sidebar__empty">
                {lang === 'pt'
                  ? 'Sem jogos deste género de momento.'
                  : 'No matches in this category right now.'}
              </p>
            ) : (
              sports.map((sport) => {
                const isSportActive = sport === activeSport;
                return (
                  <div key={sport} className="mf-sidebar__sport-group">
                    <button
                      type="button"
                      className={`mf-sidebar__sport ${isSportActive ? 'mf-sidebar__sport--active' : ''}`}
                      onClick={() => onSelectSport(sport)}
                      aria-current={isSportActive ? 'true' : undefined}
                    >
                      <span className="mf-sidebar__sport-icon" aria-hidden="true">
                        {SPORT_ICONS[sport] || '🏆'}
                      </span>
                      {sportLabel(sport, lang)}
                    </button>
                    {isSportActive && (competitions.length > 0 || canalAbertoCount > 0) && (
                      <div className="mf-sidebar__subcats">
                        <button
                          type="button"
                          className={`mf-sidebar__subcat ${!activeCompetition ? 'mf-sidebar__subcat--active' : ''}`}
                          onClick={() => onSelectCompetition(null)}
                          title={lang === 'pt' ? 'Todos os jogos' : 'All matches'}
                        >
                          <span className="mf-sidebar__subcat-label">{lang === 'pt' ? 'Todos' : 'All'}</span>
                          <span className="mf-sidebar__subcat-count">{sportMatchesCount}</span>
                        </button>
                        {canalAbertoCount > 0 && (
                          <button
                            type="button"
                            className={`mf-sidebar__subcat mf-sidebar__subcat--open ${activeCompetition === 'CanalAberto' ? 'mf-sidebar__subcat--active' : ''}`}
                            onClick={() => onSelectCompetition('CanalAberto')}
                            title={lang === 'pt' ? 'Canal Aberto' : 'Free-to-Air'}
                          >
                            <span className="mf-sidebar__subcat-label">{lang === 'pt' ? 'Canal Aberto' : 'Free-to-Air'}</span>
                            <span className="mf-sidebar__subcat-count">{canalAbertoCount}</span>
                          </button>
                        )}
                        {sortedCountries.map((country) => {
                          const isExpanded = !!expandedCountries[country];
                          const countryComps = grouped[country];
                          const countryMatchCount = countryComps.reduce(
                            (sum, comp) => sum + (competitionCounts[comp] || 0),
                            0
                          );

                          return (
                            <div key={country} className="mf-sidebar__country-group">
                              <button
                                type="button"
                                className="mf-sidebar__country-toggle"
                                onClick={() => toggleCountry(country)}
                                aria-expanded={isExpanded}
                              >
                                <span className="mf-sidebar__country-name">
                                  {translateCountry(country, lang)}
                                </span>
                                <span className="mf-sidebar__country-count">
                                  {countryMatchCount}
                                </span>
                                <span className={`mf-sidebar__country-chev ${isExpanded ? 'mf-sidebar__country-chev--expanded' : ''}`}>
                                  ▾
                                </span>
                              </button>
                              
                              {isExpanded && (
                                <div className="mf-sidebar__country-subcats">
                                  {countryComps.map((c) => (
                                    <button
                                      key={c}
                                      type="button"
                                      className={`mf-sidebar__subcat ${activeCompetition === c ? 'mf-sidebar__subcat--active' : ''}`}
                                      onClick={() => onSelectCompetition(c)}
                                      title={translateCompetition(c, lang)}
                                    >
                                      <span className="mf-sidebar__subcat-label">{translateCompetition(c, lang)}</span>
                                      <span className="mf-sidebar__subcat-count">{competitionCounts[c] || 0}</span>
                                    </button>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}
      {view === 'newspapers' && (
        <div className="mf-sidebar__section">
          <div className="mf-sidebar__section-title">{lang === 'pt' ? 'Países' : 'Countries'}</div>
          <div className="mf-sidebar__subcats">
            <button
              type="button"
              className={`mf-sidebar__subcat ${activeNewspaperCountry === 'all' ? 'mf-sidebar__subcat--active' : ''}`}
              onClick={() => {
                onSelectNewspaperCountry('all');
                onSelectNewspaperCategory('all');
              }}
            >
              <span className="mf-sidebar__subcat-label">{lang === 'pt' ? 'Todos os Jornais' : 'All Newspapers'}</span>
            </button>

            {Object.keys(COUNTRY_META)
              .filter((code) => {
                if (!availableNewspaperCountries || availableNewspaperCountries.length === 0) return true;
                return availableNewspaperCountries.includes(code);
              })
              .sort((codeA, codeB) => {
                if (codeA === 'PT') return -1;
                if (codeB === 'PT') return 1;
                const nameA = lang === 'pt' ? COUNTRY_META[codeA]?.namePt : COUNTRY_META[codeA]?.nameEn;
                const nameB = lang === 'pt' ? COUNTRY_META[codeB]?.namePt : COUNTRY_META[codeB]?.nameEn;
                return (nameA || codeA).localeCompare(nameB || codeB, lang);
              })
              .map((code) => {
                const country = COUNTRY_META[code];
                const isCountryActive = activeNewspaperCountry === code;

                return (
                  <button
                    key={code}
                    type="button"
                    className={`mf-sidebar__subcat ${isCountryActive ? 'mf-sidebar__subcat--active' : ''}`}
                    onClick={() => {
                      onSelectNewspaperCountry(code);
                      onSelectNewspaperCategory('all');
                    }}
                  >
                    <span className="mf-sidebar__subcat-label">
                      {lang === 'pt' ? country.namePt : country.nameEn}
                    </span>
                  </button>
                );
              })}
          </div>
        </div>
      )}

      {view === 'news' && (
        <div className="mf-sidebar__section">
          <div className="mf-sidebar__section-title">{lang === 'pt' ? 'Fontes de Notícias' : 'News Sources'}</div>
          <div className="mf-sidebar__subcats">
            <button
              type="button"
              className={`mf-sidebar__subcat ${activeNewsSource === 'all' ? 'mf-sidebar__subcat--active' : ''}`}
              onClick={() => onSelectNewsSource('all')}
            >
              <span className="mf-sidebar__subcat-label">
                {lang === 'pt' ? 'Todas as Fontes' : 'All Sources'}
              </span>
            </button>
            {availableNewsSources.map((src) => {
              const isSourceActive = activeNewsSource === src.id;
              return (
                <button
                  key={src.id}
                  type="button"
                  className={`mf-sidebar__subcat ${isSourceActive ? 'mf-sidebar__subcat--active' : ''}`}
                  onClick={() => onSelectNewsSource(src.id)}
                >
                  <span className="mf-sidebar__subcat-label">{src.name}</span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="mf-sidebar__footer">
        {isDev && (
          <button className="mf-sidebar__foot-btn" onClick={onRefresh} disabled={refreshing}>
            <span aria-hidden="true">⟳</span> {refreshing ? '…' : lang === 'pt' ? 'Atualizar' : 'Refresh'}
          </button>
        )}
        <button
          className="mf-sidebar__foot-btn"
          onClick={onOpenLang}
          aria-label={lang === 'pt' ? 'Selecionar idioma' : 'Select language'}
        >
          <span aria-hidden="true"><Icon name="globe" /></span> {lang === 'pt' ? 'Idioma' : 'Language'}
        </button>
        <a
          className="mf-sidebar__foot-btn"
          href="https://buymeacoffee.com/match_finder"
          target="_blank"
          rel="noopener noreferrer"
        >
          <span aria-hidden="true"><Icon name="heart" /></span> {lang === 'pt' ? 'Apoiar' : 'Support'}
        </a>
      </div>
    </aside>
  );
}
