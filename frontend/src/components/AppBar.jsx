import Icon from './Icon';
export default function AppBar({
  lang,
  onOpenLang,
  onOpenSearch,
  searchQuery,
  isDev,
  onRefresh,
  refreshing,
}) {
  return (
    <div className="mf-appbar">
      <div className="mf-brand">
        <span className="mf-brand__logo" aria-hidden="true"><Icon name="ball" /></span>
        <span className="mf-brand__text">
          <span className="mf-brand__name">MATCH FINDER</span>
          <span className="mf-brand__tag">{lang === 'pt' ? 'Onde dá a bola' : 'Where to watch'}</span>
        </span>
      </div>

      <button
        type="button"
        className={`mf-searchbtn ${searchQuery ? 'mf-searchbtn--active' : ''}`}
        onClick={onOpenSearch}
        aria-label={lang === 'pt' ? 'Pesquisar' : 'Search'}
      >
        <span className="mf-searchbtn__icon" aria-hidden="true"><Icon name="search" /></span>
        <span className="mf-searchbtn__text">
          {searchQuery ||
            (lang === 'pt' ? 'Procurar equipas, ligas ou canais…' : 'Search teams, leagues or channels…')}
        </span>
        <span className="mf-searchbtn__kbd" aria-hidden="true">⌘K</span>
      </button>

      <div className="mf-appbar__actions">
        {isDev && (
          <button
            className="mf-iconbtn"
            onClick={onRefresh}
            disabled={refreshing}
            aria-label={lang === 'pt' ? 'Atualizar dados' : 'Refresh data'}
          >
            {refreshing ? '…' : '⟳'}
          </button>
        )}
        <a
          className="mf-iconbtn"
          href="https://buymeacoffee.com/match_finder"
          target="_blank"
          rel="noopener noreferrer"
          aria-label={lang === 'pt' ? 'Apoiar o projeto' : 'Support the project'}
        >
          <Icon name="heart" />
        </a>
        <button
          className="mf-iconbtn"
          onClick={onOpenLang}
          aria-label={lang === 'pt' ? 'Selecionar idioma' : 'Select language'}
          title={lang === 'pt' ? 'Idioma' : 'Language'}
        >
          <Icon name="globe" />
        </button>
      </div>
    </div>
  );
}
