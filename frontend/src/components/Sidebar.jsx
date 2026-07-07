/**
 * Sidebar — desktop-only left navigation (hidden on mobile via CSS).
 * Contains brand, search launcher, view switch (Jogos/Favoritos),
 * the gender toggle + vertical sport list, and footer actions.
 */
import { SPORT_ICONS } from './SportTabs';
import { sportLabel } from '../utils/translate';
import GenderToggle from './GenderToggle';

export default function Sidebar({
  lang,
  onToggleLang,
  onOpenSearch,
  searchQuery,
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

      <button
        type="button"
        className={`mf-sidebar__search ${searchQuery ? 'mf-sidebar__search--active' : ''}`}
        onClick={onOpenSearch}
      >
        <span aria-hidden="true">🔍</span>
        <span className="mf-sidebar__search-text">
          {searchQuery || (lang === 'pt' ? 'Procurar…' : 'Search…')}
        </span>
        <span className="mf-sidebar__kbd" aria-hidden="true">⌘K</span>
      </button>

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
              sports.map((sport) => (
                <button
                  key={sport}
                  type="button"
                  className={`mf-sidebar__sport ${sport === activeSport ? 'mf-sidebar__sport--active' : ''}`}
                  onClick={() => onSelectSport(sport)}
                  aria-current={sport === activeSport ? 'true' : undefined}
                >
                  <span className="mf-sidebar__sport-icon" aria-hidden="true">
                    {SPORT_ICONS[sport] || '🏆'}
                  </span>
                  {sportLabel(sport, lang)}
                </button>
              ))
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
          <span aria-hidden="true">🌐</span> {lang === 'pt' ? 'English' : 'Português'}
        </button>
        <a
          className="mf-sidebar__foot-btn"
          href="https://buymeacoffee.com/match_finder"
          target="_blank"
          rel="noopener noreferrer"
        >
          <span aria-hidden="true">💛</span> {lang === 'pt' ? 'Apoiar' : 'Support'}
        </a>
      </div>
    </aside>
  );
}
