import { useState } from 'react';
import FullScreen, { closeFullScreen } from './FullScreen';
import Icon from './Icon';
import { timeAgo } from './NewsCard';

/** The complete article as plain text: no adverts, no pop-ups, large print. */
export default function ArticleReader({ article, lang, onClose }) {
  const pt = lang === 'pt';
  const [imgOk, setImgOk] = useState(!!article.image);
  const published = new Date(article.pubDate).toLocaleString(pt ? 'pt-PT' : 'en-GB', { day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' });
  return (
    <FullScreen className="reader" onClose={onClose} label={article.title}>
      <div className="reader__bar">
        <button type="button" className="btn" onClick={closeFullScreen}><Icon name="back" />{pt ? 'Voltar às notícias' : 'Back to news'}</button>
      </div>
      <article className="reader__body">
        {imgOk && <img className="reader__img" src={article.image} alt="" referrerPolicy="no-referrer" onError={() => setImgOk(false)} />}
        <h1 className="reader__title">{article.title}</h1>
        <p className="reader__meta">{article.source} · {published} ({timeAgo(article.pubDate, lang)})</p>
        <div className="reader__text">{article.paragraphs.map((p, i) => <p key={i}>{p}</p>)}</div>
        <p className="reader__source">
          {pt ? 'Notícia publicada por ' : 'Story published by '}<strong>{article.source}</strong>.{' '}
          <a href={article.link} target="_blank" rel="noopener noreferrer">{pt ? 'Ver no site original' : 'View on the original site'} <Icon name="external" size={18} /></a>
        </p>
        <button type="button" className="btn btn--block" style={{ marginTop: '1.5rem' }} onClick={closeFullScreen}>
          <Icon name="back" />{pt ? 'Voltar às notícias' : 'Back to news'}</button>
      </article>
    </FullScreen>
  );
}
