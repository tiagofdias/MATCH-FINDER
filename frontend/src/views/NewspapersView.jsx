import { useMemo, useState } from 'react';
import ArticleReader from '../components/ArticleReader';
import Icon from '../components/Icon';
import NewsCard from '../components/NewsCard';
import { COVERS, paperHighlights } from '../utils/papers';
import { dayLabel } from '../utils/sports';

export default function NewspapersView({ news, lang, timezone }) {
  const pt = lang === 'pt';
  const { articles, loading, error } = news;
  const [open, setOpen] = useState(null);
  const papers = useMemo(() => paperHighlights(articles), [articles]);
  const day = iso => dayLabel(new Date(iso).toLocaleDateString('en-CA', { timeZone: timezone }), lang, timezone);

  return (
    <>
      <header className="heading"><h1>{pt ? 'Jornais' : 'Papers'}</h1><p>{pt ? 'As notícias mais recentes de cada jornal' : 'The latest stories from each paper'}</p></header>
      <div className="covers-links">
        <a className="btn btn--primary" href={COVERS.sports} target="_blank" rel="noopener noreferrer">{pt ? 'Ver as capas no SAPO' : 'See the covers on SAPO'}<Icon name="external" size={18} /></a>
        <a className="btn" href={COVERS.all} target="_blank" rel="noopener noreferrer">{pt ? 'Todos os jornais' : 'All papers'}<Icon name="external" size={18} /></a>
      </div>

      {loading && <div className="loading" role="status"><span className="spinner" />{pt ? 'A carregar notícias…' : 'Loading news…'}</div>}
      {error && <p className="notice" role="alert">{pt ? 'Não foi possível carregar as notícias. Tente mais tarde.' : 'Could not load the news. Try again later.'}</p>}

      <div className="papers">{papers.map(({ name, stories: [first, ...rest] }) => (
        <section key={name} className="paper">
          <h2 className="paper__name">{name}<span>{day(first.pubDate)}</span></h2>
          <NewsCard article={first} lang={lang} onOpen={setOpen} />
          <ul className="paper__more">{rest.map(a => <li key={a.id}><button type="button" onClick={() => setOpen(a)}>{a.title}</button></li>)}</ul>
        </section>
      ))}</div>

      {open && <ArticleReader article={open} lang={lang} onClose={() => setOpen(null)} />}
    </>
  );
}
