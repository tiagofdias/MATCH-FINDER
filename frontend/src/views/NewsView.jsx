import { useMemo, useState } from 'react';
import NewsCard from '../components/NewsCard';
import ArticleReader from '../components/ArticleReader';
import Icon from '../components/Icon';
import { SPORT_ICONS, orderSports, sportName } from '../utils/sports';
import { sportLabel } from '../utils/translate';
import { articleMatchesTeams, fold } from '../utils/preferences';

const PAGE = 20;

export default function NewsView({ news, lang, preferences }) {
  const pt = lang === 'pt';
  const { articles, loading, error } = news;
  const [sport, setSport] = useState('Futebol');
  const [mineOnly, setMineOnly] = useState(false);
  const [query, setQuery] = useState('');
  const [shown, setShown] = useState(PAGE);
  const [open, setOpen] = useState(null);
  const following = [...preferences.favoriteTeams, ...preferences.favoriteNations];

  const counts = useMemo(() => {
    const c = {};
    for (const a of articles) c[a.sport] = (c[a.sport] || 0) + 1;
    return c;
  }, [articles]);
  const sports = orderSports(counts);

  const list = useMemo(() => {
    const q = fold(query);
    return articles.filter(a => (sport === 'all' || a.sport === sport)
      && (!mineOnly || articleMatchesTeams(a, following))
      && (!q || fold(`${a.title} ${a.snippet} ${a.source}`).includes(q)));
  }, [articles, sport, mineOnly, following.join('|'), query]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = s => { setSport(s); setShown(PAGE); };

  return (
    <>
      <h1 className="page-title">{pt ? 'Notícias do desporto' : 'Sports news'}</h1>
      <p className="page-intro">{pt ? 'Só notícias de desporto, completas e sem publicidade. Toque numa notícia para a ler.' : 'Only sports stories, complete and without adverts. Tap a story to read it.'}</p>

      <div className="panel">
        <div>
          <p className="panel__label" id="label-news-sport">{pt ? 'Desporto' : 'Sport'}</p>
          <div className="choices choices--scroll" role="group" aria-labelledby="label-news-sport">
            {sports.map(s => <button key={s} type="button" className="choice" aria-pressed={s === sport} onClick={() => choose(s)}>
              <span aria-hidden="true">{SPORT_ICONS[s] || '🏅'}</span>{sportName(s, lang, sportLabel)} <small>{counts[s]}</small></button>)}
            <button type="button" className="choice" aria-pressed={sport === 'all'} onClick={() => choose('all')}>
              {pt ? 'Todos os desportos' : 'All sports'} <small>{articles.length}</small></button>
          </div>
        </div>
        <div className="toolbar">
          <label className="field">{pt ? 'Procurar nas notícias' : 'Search the news'}
            <span className="search"><Icon name="search" size={20} />
              <input className="input" type="search" value={query} onChange={e => { setQuery(e.target.value); setShown(PAGE); }} placeholder={pt ? 'Ex.: Mourinho' : 'E.g. Mourinho'} /></span>
          </label>
          {following.length > 0 && <label className="switch"><input type="checkbox" checked={mineOnly} onChange={e => { setMineOnly(e.target.checked); setShown(PAGE); }} />
            {pt ? 'Só das minhas equipas' : 'Only my teams'}</label>}
        </div>
      </div>

      {loading && <div className="loading" role="status"><span className="spinner" />{pt ? 'A carregar notícias…' : 'Loading news…'}</div>}
      {error && <p className="notice notice--warn section" role="alert">{pt ? 'Não foi possível carregar as notícias. Verifique a ligação à internet e tente mais tarde.' : 'Could not load the news. Check your internet connection and try again later.'}</p>}

      {!loading && !error && (list.length > 0
        ? <div className="news-list section">{list.slice(0, shown).map(a => <NewsCard key={a.id} article={a} lang={lang} onOpen={setOpen} />)}</div>
        : <div className="empty section"><span className="empty__icon" aria-hidden="true">📰</span>
            <p><strong>{pt ? 'Não há notícias com estas escolhas.' : 'No stories match these choices.'}</strong></p>
            <p className="muted">{pt ? 'Experimente outro desporto ou "Todos os desportos".' : 'Try another sport or "All sports".'}</p></div>)}

      {list.length > shown && <button type="button" className="btn btn--block section" onClick={() => setShown(n => n + PAGE)}>
        {pt ? `Mostrar mais notícias (${list.length - shown})` : `Show more stories (${list.length - shown})`}</button>}

      {open && <ArticleReader article={open} lang={lang} onClose={() => setOpen(null)} />}
    </>
  );
}
