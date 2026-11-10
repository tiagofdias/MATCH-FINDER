import { memo, useState } from 'react';
import { sportName } from '../utils/sports';
import { sportLabel } from '../utils/translate';

export function timeAgo(iso, lang) {
  const pt = lang === 'pt';
  const mins = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (mins < 60) return pt ? `há ${mins} min` : `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return pt ? `há ${h} ${h === 1 ? 'hora' : 'horas'}` : `${h} ${h === 1 ? 'hour' : 'hours'} ago`;
  const d = Math.round(h / 24);
  return pt ? `há ${d} ${d === 1 ? 'dia' : 'dias'}` : `${d} ${d === 1 ? 'day' : 'days'} ago`;
}

function NewsCard({ article, lang, onOpen }) {
  const [imgOk, setImgOk] = useState(!!article.image);
  const pt = lang === 'pt';
  return (
    <button type="button" className="news-card" onClick={() => onOpen(article)}>
      {imgOk
        ? <img className="news-card__img" src={article.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setImgOk(false)} />
        : <span className="news-card__img" aria-hidden="true" />}
      <span className="news-card__body">
        <strong className="news-card__title">{article.title}</strong>
        <span className="news-card__meta">{article.source} · {timeAgo(article.pubDate, lang)} · {sportName(article.sport, lang, sportLabel)}</span>
        <span className="muted">{article.snippet}</span>
        <span className="news-card__more">{pt ? 'Ler a notícia completa' : 'Read the full story'}</span>
      </span>
    </button>
  );
}

export default memo(NewsCard);
