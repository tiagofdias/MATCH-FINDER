import { memo, useState } from 'react';

function decodeEntities(str) {
  if (!str) return '';
  return str
    .replace(/&#0*39;/g, "'")
    .replace(/&#0*34;/g, '"')
    .replace(/&#x27;/gi, "'")
    .replace(/&#x22;/gi, '"')
    .replace(/&quot;/gi, '"')
    .replace(/&apos;/gi, "'")
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)));
}

function formatRelativeTime(dateStr, lang = 'pt') {
  if (!dateStr) return '';
  const now = new Date();
  const pub = new Date(dateStr);
  const diffMs = now - pub;
  const diffSec = Math.floor(diffMs / 1000);
  const diffMin = Math.floor(diffSec / 60);
  const diffHours = Math.floor(diffMin / 60);
  const diffDays = Math.floor(diffHours / 24);

  if (diffMin < 1) return lang === 'pt' ? 'Agora mesmo' : 'Just now';
  if (diffMin < 60) return lang === 'pt' ? `Há ${diffMin}m` : `${diffMin}m ago`;
  if (diffHours < 24) return lang === 'pt' ? `Há ${diffHours}h` : `${diffHours}h ago`;
  if (diffDays === 1) return lang === 'pt' ? 'Ontem' : 'Yesterday';
  return lang === 'pt' ? `Há ${diffDays}d` : `${diffDays}d ago`;
}

function NewsCard({ article, lang = 'pt', onSelectArticle }) {
  const [imgError, setImgError] = useState(false);
  const timeStr = formatRelativeTime(article.pubDate, lang);

  const isGenericImage = (url) => {
    if (!url) return true;
    const u = url.toLowerCase();
    return u.includes('googleusercontent') || u.includes('rtp-deporto_default') || u.includes('site-logo') || u.includes('site-icon') || u.includes('favicon');
  };

  const hasImage = article.image && !isGenericImage(article.image) && !imgError;

  const handleClick = (e) => {
    if (onSelectArticle) {
      e.preventDefault();
      onSelectArticle(article);
    }
  };

  return (
    <article className="news-card" onClick={handleClick} style={{ cursor: 'pointer' }}>
      <div className="news-card__img-wrapper">
        {hasImage ? (
          <img
            src={article.image}
            alt={article.title}
            className="news-card__img"
            loading="lazy"
            referrerPolicy="no-referrer"
            onError={() => setImgError(true)}
          />
        ) : (
          <div
            className="news-card__fallback-img"
            style={{
              background: `linear-gradient(135deg, ${article.sourceColor || '#3ee9a0'}44 0%, #0d1527 100%)`,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              width: '100%',
              height: '100%',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            <div
              style={{
                position: 'absolute',
                inset: 0,
                background: `radial-gradient(circle at 50% 50%, ${article.sourceColor || '#3ee9a0'}33, transparent 70%)`,
              }}
            />
            <span
              style={{
                fontSize: '1.25rem',
                fontWeight: 800,
                letterSpacing: '0.05em',
                color: '#ffffff',
                textShadow: '0 2px 10px rgba(0,0,0,0.6)',
                zIndex: 1,
                textTransform: 'uppercase',
              }}
            >
              {article.source}
            </span>
          </div>
        )}
      </div>

      <div className="news-card__body">
        <div className="news-card__meta">
          <span
            className="news-card__source"
            style={{
              '--src-color': article.sourceColor || '#3ee9a0',
              backgroundColor: `${article.sourceColor || '#3ee9a0'}22`,
              color: article.sourceColor || '#3ee9a0',
              borderColor: `${article.sourceColor || '#3ee9a0'}44`,
            }}
          >
            {article.source}
          </span>
          <span className="news-card__time">{timeStr}</span>
        </div>

        <h3 className="news-card__title">
          <span className="news-card__title-link">
            {decodeEntities(article.title)}
          </span>
        </h3>

        {article.snippet && (
          <p className="news-card__snippet">{decodeEntities(article.snippet)}</p>
        )}

        <div className="news-card__footer">
          <button
            type="button"
            className="news-card__read-btn"
            onClick={handleClick}
            style={{ border: 'none', cursor: 'pointer' }}
          >
            📖 {lang === 'pt' ? 'Ler Notícia' : 'Read Article'}
          </button>
        </div>
      </div>
    </article>
  );
}

export default memo(NewsCard);
