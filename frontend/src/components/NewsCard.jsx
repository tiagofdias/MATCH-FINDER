import { memo, useState } from 'react';
import { sportName } from '../utils/sports';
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
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(!article.image);
  return (
    <button type="button" className={`news-card ${lead ? 'news-card--lead' : ''}`} onClick={() => onOpen(article)}>
      {/* The paper's name stands in until the picture arrives, or for good when it never does. */}
      <span className="news-card__pic" aria-hidden="true"><span>{article.source}</span>
        {!failed && <img className={`news-card__img ${ready ? 'is-ready' : ''}`} src={article.image} alt="" loading={lead ? 'eager' : 'lazy'} referrerPolicy="no-referrer"
          onLoad={() => setReady(true)} onError={() => setFailed(true)} />}</span>
      <span className="news-card__body">
        <span className="news-card__meta">
          {showSport && <span className="sport-tag">{sportName(article.sport, lang, sportLabel)}</span>}
          <span>{article.source}, {timeAgo(article.pubDate, lang)}</span>
        </span>
        <strong className="news-card__title">{article.title}</strong>
        {lead && <span className="news-card__snippet">{article.snippet}</span>}
      </span>
    </button>
  );
}

export default memo(NewsCard);
