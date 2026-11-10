import { useMemo, useState } from 'react';
import NewsCard from '../components/NewsCard';
import ArticleReader from '../components/ArticleReader';
import MatchFilters from '../components/MatchFilters';
import { orderSports } from '../utils/sports';
import { articleMatchesTeams, fold } from '../utils/preferences';

const PAGE = 21;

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
  const sports = orderSports({ ...counts, Futebol: counts.Futebol || 0 });

  const list = useMemo(() => {
    const q = fold(query);
    return articles.filter(a => (sport === 'all' || a.sport === sport)
      && (!mineOnly || articleMatchesTeams(a, following))
      && (!q || fold(`${a.title} ${a.snippet} ${a.source}`).includes(q)));
  }, [articles, sport, mineOnly, following.join('|'), query]); // eslint-disable-line react-hooks/exhaustive-deps

  const choose = s => { setSport(s); setShown(PAGE); };
  const page = list.slice(0, shown);

  return (
    <>
      <header className="guide-heading"><h1>{pt ? 'Notícias' : 'News'}</h1><span>{list.length} {pt ? 'notícias' : 'stories'}</span></header>
      <MatchFilters mode="news" lang={lang} sports={sports} sport={sport} onSport={choose}
        query={query} onQuery={value => { setQuery(value); setShown(PAGE); }}
        hasTeams={following.length > 0} mineOnly={mineOnly} onMineOnly={value => { setMineOnly(value); setShown(PAGE); }} />

      {loading && <div className="loading" role="status"><span className="spinner" />{pt ? 'A carregar notícias…' : 'Loading news…'}</div>}
      {error && <p className="notice" role="alert">{pt ? 'Não foi possível carregar as notícias. Tente mais tarde.' : 'Could not load the news. Try again later.'}</p>}

      {!loading && !error && (page.length > 0
        ? <div className="news-list">{page.map((a, i) => <NewsCard key={a.id} article={a} lang={lang} onOpen={setOpen} lead={i === 0 && !query} showSport={sport === 'all'} />)}</div>
        : <div className="empty"><p className="empty__title">{pt ? 'Sem notícias para estas escolhas' : 'No stories for these choices'}</p>
            <p className="muted">{pt ? 'Experimente outro desporto.' : 'Try another sport.'}</p></div>)}

      {list.length > shown && <button type="button" className="btn btn--block more-btn" onClick={() => setShown(n => n + PAGE)}>
        {pt ? 'Mostrar mais notícias' : 'Show more stories'}</button>}

      {open && <ArticleReader article={open} lang={lang} onClose={() => setOpen(null)} />}
    </>
  );
}
