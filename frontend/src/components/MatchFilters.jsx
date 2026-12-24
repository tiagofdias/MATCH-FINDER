import Icon from './Icon';
import { useEffect, useId, useRef, useState } from 'react';
import { sportLabel, translateCompetition } from '../utils/translate';
import { shortCompetition } from '../utils/sports';

export default function MatchFilters({ lang, sports, sport, onSport, competitions = [], competition = '', onCompetition, channelMode = 'all', onChannelMode, query, onQuery, mode = 'matches', mineOnly = false, onMineOnly, hasTeams = false, defaultSport = 'Futebol', title }) {
  const pt = lang === 'pt';
  const isNews = mode === 'news';
  const [expanded, setExpanded] = useState(false);
  const [searching, setSearching] = useState(false);
  const searchField = useRef(null);
  useEffect(() => { if (searching) searchField.current?.focus(); }, [searching]);
  const panelId = useId();
  const extraCount = isNews ? Number(mineOnly) : Number(!!competition) + Number(channelMode === 'free');
  const primary = ['Futebol', ...sports.filter(s => s !== 'Futebol')].slice(0, 4);
  const chooseSport = value => { onSport(value); onCompetition?.(''); };
  const reset = () => { chooseSport(defaultSport); onChannelMode?.('all'); onMineOnly?.(false); onQuery(''); };
  return <>
    <div className="title-row">
      {title}
      <div className="mobile-tools">
        <button type="button" className="icon-btn" aria-expanded={searching || !!query} aria-label={pt ? 'Pesquisar' : 'Search'}
          onClick={() => { if (searching || query) onQuery(''); setSearching(!(searching || query)); }}><Icon name={searching || query ? 'close' : 'search'} size={22} /></button>
        <button type="button" className="mobile-filter-toggle" aria-expanded={expanded} aria-controls={panelId} aria-label={`${pt ? 'Filtros' : 'Filters'}: ${sport === 'all' ? (pt ? 'Todos os desportos' : 'All sports') : sportLabel(sport, lang)}`} onClick={() => setExpanded(value => !value)}><Icon name="filter" size={16} /><span>{sport === 'all' ? (pt ? 'Todos' : 'All sports') : sportLabel(sport, lang)}</span>{extraCount > 0 && <small>{extraCount}</small>}</button>
      </div>
    </div>
    <div className={`guide-filters ${expanded ? 'is-expanded' : ''} ${searching || query ? 'is-searching' : ''}`} role="group" aria-label={isNews ? (pt ? 'Filtrar notícias' : 'Filter news') : (pt ? 'Filtrar jogos' : 'Filter games')}>
    <div className="guide-filters__top">
      <div className="sport-switch" role="group" aria-label={pt ? 'Desporto' : 'Sport'}>
        {primary.map(s => <button key={s} type="button" aria-pressed={sport === s} onClick={() => chooseSport(s)}>{sportLabel(s, lang)}</button>)}
        <label className={`sport-more sport-more--desktop ${!primary.includes(sport) ? 'is-selected' : ''}`}><span className="visually-hidden">{pt ? 'Mais desportos' : 'More sports'}</span><select value={primary.includes(sport) ? '' : sport} onChange={e => chooseSport(e.target.value)}><option value="" disabled>{pt ? 'Mais' : 'More'}</option><option value="all">{pt ? 'Todos' : 'All sports'}</option>{sports.filter(s => !primary.includes(s)).map(s => <option key={s} value={s}>{sportLabel(s, lang)}</option>)}</select></label>
        <label className={`sport-more sport-more--mobile ${sport !== 'Futebol' ? 'is-selected' : ''}`}><span className="visually-hidden">{pt ? 'Outros desportos' : 'Other sports'}</span><select value={sport === 'Futebol' ? '' : sport} onChange={e => chooseSport(e.target.value)}><option value="" disabled>{pt ? 'Outros desportos' : 'Other sports'}</option><option value="all">{pt ? 'Todos' : 'All sports'}</option>{sports.filter(s => s !== 'Futebol').map(s => <option key={s} value={s}>{sportLabel(s, lang)}</option>)}</select></label>
      </div>
      <label className="guide-search"><Icon name="search" size={16} /><span className="visually-hidden">{isNews ? (pt ? 'Pesquisar notícias' : 'Search news') : (pt ? 'Pesquisar equipa ou competição' : 'Search team or competition')}</span><input ref={searchField} type="search" value={query} onChange={e => onQuery(e.target.value)} placeholder={pt ? 'Pesquisar' : 'Search'} /></label>
    </div>
    <div className="guide-filters__bottom" id={panelId}>
      <label className="mobile-sport-pick"><span>{pt ? 'Desporto' : 'Sport'}</span><select value={sport} onChange={e => chooseSport(e.target.value)}><option value="all">{pt ? 'Todos os desportos' : 'All sports'}</option>{[...new Set(['Futebol', ...sports])].map(s => <option key={s} value={s}>{sportLabel(s, lang)}</option>)}</select></label>
      {!isNews && <><label className="competition-pick"><span className="visually-hidden">{pt ? 'Competição' : 'Competition'}</span><select value={competition} onChange={e => onCompetition(e.target.value)}><option value="">{pt ? 'Todas as competições' : 'All competitions'}</option>{competitions.map(c => <option key={c.name} value={c.name}>{shortCompetition(translateCompetition(c.name, lang))}</option>)}</select></label>
        <label className="free-choice"><input type="checkbox" checked={channelMode === 'free'} onChange={e => onChannelMode(e.target.checked ? 'free' : 'all')} /><span>{pt ? 'Só canais gratuitos' : 'Free-to-air only'}</span></label></>}
      {isNews && hasTeams && <label className="free-choice news-team-choice"><input type="checkbox" checked={mineOnly} onChange={e => onMineOnly(e.target.checked)} /><span>{pt ? 'Só das minhas equipas' : 'Only my teams'}</span></label>}
      {(sport !== defaultSport || query || extraCount > 0) && <button type="button" className="filter-reset" onClick={reset}>{pt ? 'Repor' : 'Reset'}</button>}
      <button type="button" className="mobile-filter-done" onClick={() => setExpanded(false)}>{isNews ? (pt ? 'Ver notícias' : 'Show news') : (pt ? 'Ver jogos' : 'Show games')}<Icon name="check" size={15} /></button>
    </div>
  </div>
  </>;
}
