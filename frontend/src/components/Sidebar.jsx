/**
 * Sidebar — desktop-only left navigation (hidden on mobile via CSS).
 * Contains brand, search launcher, view switch (Jogos/Favoritos),
 * the gender toggle + vertical sport list, and footer actions.
 */
import { SPORT_ICONS } from './SportTabs';
import { sportLabel, translateCompetition } from '../utils/translate';
import GenderToggle from './GenderToggle';

export default function Sidebar({
  lang,
  onToggleLang,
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
}) {
  return (
    <aside className="mf-sidebar" aria-label={lang === 'pt' ? 'Navegação' : 'Navigation'}>
      <div className="mf-sidebar__brand">
        <span className="mf-sidebar__logo" aria-hidden="true">⚽</span>
        <span className="mf-sidebar__brand-text">
          <span className="mf-sidebar__name">MATCH FINDER</span>
          <span className="mf-sidebar__tag">{lang === 'pt' ? 'Onde dá a bola' : 'Where to watch'}</span>
        </span>
      </div>

      <div className="mf-sidebar__search-wrapper">
        <span className="mf-sidebar__search-icon" aria-hidden="true">🔍</span>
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
          <span className="mf-sidebar__view-icon" aria-hidden="true">📺</span>
          {lang === 'pt' ? 'Jogos' : 'Matches'}
          {liveCount > 0 && <span className="mf-sidebar__badge mf-sidebar__badge--live">{liveCount}</span>}
        </button>
        <button
          type="button"
          className={`mf-sidebar__view ${view === 'favourites' ? 'mf-sidebar__view--active' : ''}`}
          onClick={() => onView('favourites')}
          aria-current={view === 'favourites' ? 'page' : undefined}
        >
          <span className="mf-sidebar__view-icon" aria-hidden="true">★</span>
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
                        {competitions.map((c) => (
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
              })
            )}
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
          onClick={onToggleLang}
          aria-label={lang === 'pt' ? 'Switch to English' : 'Mudar para Português'}
        >
          <span aria-hidden="true">{lang === 'pt' ? '🇬🇧' : '🇵🇹'}</span> {lang === 'pt' ? 'English' : 'Português'}
        </button>
        <a
          className="mf-sidebar__foot-btn"
          href="https://buymeacoffee.com/match_finder"
          target="_blank"
          rel="noopener noreferrer"
        >
          <span aria-hidden="true">☕</span> {lang === 'pt' ? 'Apoiar' : 'Support'}
        </a>
      </div>
    </aside>
  );
}
