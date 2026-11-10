import Icon from './Icon';
/**
 * BottomNav — thumb-reachable navigation for phones (Fitts + Jakob).
 */
export default function BottomNav({
  view,
  onView,
  onOpenFilters,
  onSearch,
  searchActive = false,
  favCount = 0,
  liveCount = 0,
  hasActiveFilter = false,
  lang = 'pt',
}) {
  return (
    <nav className="mf-bottomnav" aria-label={lang === 'pt' ? 'Navegação principal' : 'Primary navigation'}>
      <div className="mf-bottomnav__inner">
        <button
          type="button"
          className={`mf-bottomnav__btn ${view === 'matches' ? 'mf-bottomnav__btn--active' : ''}`}
          onClick={() => onView('matches')}
          aria-current={view === 'matches' ? 'page' : undefined}
        >
          <span className="mf-bottomnav__icon" aria-hidden="true"><Icon name="play" /></span>
          {liveCount > 0 && <span className="mf-bottomnav__badge">{liveCount}</span>}
          {lang === 'pt' ? 'Jogos' : 'Matches'}
        </button>

        <button
          type="button"
          className={`mf-bottomnav__btn ${view === 'favourites' ? 'mf-bottomnav__btn--active' : ''}`}
          onClick={() => onView('favourites')}
          aria-current={view === 'favourites' ? 'page' : undefined}
        >
          <span className="mf-bottomnav__icon" aria-hidden="true"><Icon name="star" /></span>
          {favCount > 0 && (
            <span
              className="mf-bottomnav__badge"
              style={{ background: 'var(--gold)', color: 'var(--primary-ink)' }}
            >
              {favCount}
            </span>
          )}
          {lang === 'pt' ? 'Favoritos' : 'Favourites'}
        </button>

        <button
          type="button"
          className={`mf-bottomnav__btn ${view === 'newspapers' ? 'mf-bottomnav__btn--active' : ''}`}
          onClick={() => onView('newspapers')}
          aria-current={view === 'newspapers' ? 'page' : undefined}
        >
          <span className="mf-bottomnav__icon" aria-hidden="true"><Icon name="news" /></span>
          {lang === 'pt' ? 'Jornais' : 'Newspapers'}
        </button>

        <button
          type="button"
          className={`mf-bottomnav__btn ${view === 'news' ? 'mf-bottomnav__btn--active' : ''}`}
          onClick={() => onView('news')}
          aria-current={view === 'news' ? 'page' : undefined}
        >
          <span className="mf-bottomnav__icon" aria-hidden="true"><Icon name="news" /></span>
          {lang === 'pt' ? 'Notícias' : 'News'}
        </button>

        <button
          type="button"
          className={`mf-bottomnav__btn ${searchActive ? 'mf-bottomnav__btn--active' : ''}`}
          onClick={onSearch}
          aria-label={lang === 'pt' ? 'Pesquisar' : 'Search'}
        >
          <span className="mf-bottomnav__icon" aria-hidden="true"><Icon name="search" /></span>
          {lang === 'pt' ? 'Pesquisar' : 'Search'}
        </button>

        <button
          type="button"
          className={`mf-bottomnav__btn ${hasActiveFilter ? 'mf-bottomnav__btn--active' : ''}`}
          onClick={onOpenFilters}
        >
          <span className="mf-bottomnav__icon" aria-hidden="true"><Icon name="filter" /></span>
          {lang === 'pt' ? 'Filtros' : 'Filters'}
        </button>
      </div>
    </nav>
  );
}
