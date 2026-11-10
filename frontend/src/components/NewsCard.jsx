import { memo, useState } from 'react';
import { sportColor, sportName } from '../utils/sports';
import { sportLabel } from '../utils/translate';

export function timeAgo(iso, lang) {
  const pt = lang === 'pt';
  const mins = Math.max(1, Math.round((Date.now() - Date.parse(iso)) / 60000));
  if (mins < 60) return pt ? `há ${mins} min` : `${mins} min ago`;
  const h = Math.round(mins / 60);
  if (h < 24) return pt ? `há ${h} h` : `${h} h ago`;
  const d = Math.round(h / 24);
  return pt ? `há ${d} ${d === 1 ? 'dia' : 'dias'}` : `${d} ${d === 1 ? 'day' : 'days'} ago`;
}

/** Headline first; picture, source and time support it. `lead` is the larger top story. */
function NewsCard({ article, lang, onOpen, lead = false, showSport = true }) {
  const [imgOk, setImgOk] = useState(!!article.image);
  return (
    <button type="button" className={`news-card ${lead ? 'news-card--lead' : ''} ${imgOk ? '' : 'news-card--noimg'}`} onClick={() => onOpen(article)}>
      {imgOk && <img className="news-card__img" src={article.image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setImgOk(false)} />}
      <span className="news-card__body">
        <span className="news-card__meta">
          {showSport && <span className="sport-tag" style={{ '--sport': sportColor(article.sport) }}>{sportName(article.sport, lang, sportLabel)}</span>}
          {article.source} · {timeAgo(article.pubDate, lang)}
        </span>
        <strong className="news-card__title">{article.title}</strong>
        {lead && <span className="news-card__snippet">{article.snippet}</span>}
      </span>
    </button>
  );
}

export default memo(NewsCard);
