import { useState, useEffect } from 'react';

function formatRelativeTime(dateIso, lang = 'pt') {
  if (!dateIso) return '';
  const now = Date.now();
  const time = new Date(dateIso).getTime();
  if (isNaN(time)) return '';

  const diffMs = now - time;
  const diffMins = Math.floor(diffMs / (1000 * 60));
  const diffHours = Math.floor(diffMins / 60);

  if (diffMins < 1) return lang === 'pt' ? 'Agora' : 'Just now';
  if (diffMins < 60) return `Há ${diffMins}m`;
  if (diffHours < 24) return `Há ${diffHours}h`;
  return new Date(dateIso).toLocaleDateString(lang === 'pt' ? 'pt-PT' : 'en-GB', {
    day: 'numeric',
    month: 'short',
  });
}

function isAdOrNoiseParagraph(text) {
  if (!text || text.length < 35) return true;
  const t = text.toLowerCase();

  if (
    /https?:\/\//i.test(text) ||
    t.startsWith('your ') ||
    t.includes('twitter.com') ||
    t.includes('x.com') ||
    t.includes('instagram.com') ||
    t.includes('tiktok.com') ||
    t.includes('facebook.com') ||
    t.startsWith('foto:') ||
    t.startsWith('imagem:')
  ) {
    return true;
  }

  if (
    t.includes('seguro de vida') ||
    t.includes('jogos para apostar') ||
    t.includes('renault clio') ||
    t.includes('novo renault') ||
    t.includes('patrocinado por') ||
    t.includes('publieditorial') ||
    t.includes('conteúdo patrocinado') ||
    t.includes('brand\'s life') ||
    t.includes('marca registada') ||
    t.includes('publicidade') ||
    t.includes('parceria comercial') ||
    t.includes('o microfone gaming') ||
    t.includes('bestseller da aliexpress') ||
    t.includes('cupão de desconto') ||
    t.includes('código promocional') ||
    t.includes('casa de apostas') ||
    t.includes('solverde.pt') ||
    t.includes('betano') ||
    t.includes('placard.pt')
  ) {
    return true;
  }

  if (
    t.startsWith('leia também') ||
    t.startsWith('veja também') ||
    t.startsWith('confira também') ||
    t.startsWith('saiba mais') ||
    t.startsWith('siga o') ||
    t.startsWith('siga-nos') ||
    t.startsWith('subscreva') ||
    t.startsWith('newsletter') ||
    (t.includes('vives o desporto como nós') && t.includes('adicione a bola')) ||
    t.includes('copiado ao portapapeis') ||
    t.includes('descarregue a app') ||
    t.includes('receba as notícias no whatsapp') ||
    t.includes('direitos reservados') ||
    t.includes('politica de privacidade') ||
    t.includes('termos e condições') ||
    t.includes('ver todas as notícias') ||
    t.includes('destaques') ||
    t.includes('últimas') ||
    t.includes('a não perder') ||
    t.includes('palavra-passe') ||
    t.includes('registe-se') ||
    t.includes('iniciar sessão')
  ) {
    return true;
  }

  if (/^[A-Z][^:]{3,40}:\s*["'«]/i.test(text) || (text.length < 90 && !/[.!?"]$/.test(text) && (t.includes('atacado') || t.includes('reencontro')))) {
    return true;
  }

  return false;
}

function cleanText(raw) {
  if (!raw) return '';
  let str = raw.replace(/\s+/g, ' ').trim();

  // 1. If paragraph starts with related news titles block before main sentence starting with (O|A|Os|As|Um|Uma) + Capitalized Subject + Verb
  const match = str.match(/\b(?:O|A|Os|As|Um|Uma|Este|Esta)\s+[A-Z][a-zâêîôûãõáéíóúç-]{2,40}\s+(?:venceu|empatou|perdeu|anunciou|oficializou|assinou|renovou|cumpriu|igualou|chegou|foi|é|era|será|tem|tinha|deixa|ruma|reforça|marca|bisou|marcou|orientou|garantiu|destacou|afirmou|sublinhou|referiu|iniciou)\b/i);

  if (match && match.index > 30) {
    str = str.slice(match.index).trim();
  }

  return str.trim();
}

export default function NewsReaderModal({ article, isOpen, onClose, lang = 'pt' }) {
  const [animate, setAnimate] = useState(false);
  const [liveParagraphs, setLiveParagraphs] = useState([]);
  const [fetchingBody, setFetchingBody] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const t = setTimeout(() => setAnimate(true), 20);
      return () => clearTimeout(t);
    }
    setAnimate(false);
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && article) {
      if (article.sport && article.paragraphs && article.paragraphs.length > 0) {
        // Articles from scripts/news are already cleaned server-side; these browser-side
        // rules are too broad for them (e.g. they drop any paragraph containing "últimas").
        setLiveParagraphs(article.paragraphs);
        setFetchingBody(false);
      } else if (article.paragraphs && article.paragraphs.length > 0) {
        const cleaned = article.paragraphs
          .map(cleanText)
          .filter((p) => !isAdOrNoiseParagraph(p));
        setLiveParagraphs(cleaned);
        setFetchingBody(false);
      } else {
        const initial = article.snippet && !isAdOrNoiseParagraph(article.snippet) ? [cleanText(article.snippet)] : [];
        setLiveParagraphs(initial);
        setFetchingBody(true);

        if (article.link) {
          const proxyUrl = `https://api.allorigins.win/raw?url=${encodeURIComponent(article.link)}`;
          fetch(proxyUrl)
            .then((res) => (res.ok ? res.text() : ''))
            .then((html) => {
              if (!html) return;
              const parser = new DOMParser();
              const doc = parser.parseFromString(html, 'text/html');

              // Remove noise
              doc.querySelectorAll('script, style, header, footer, nav, aside').forEach((el) => el.remove());

              const pNodes = Array.from(doc.querySelectorAll('p'));
              const cleanTexts = [];

              for (const p of pNodes) {
                const txt = cleanText(p.textContent || '');
                if (!isAdOrNoiseParagraph(txt)) {
                  if (cleanTexts.length === 0 || cleanTexts[cleanTexts.length - 1] !== txt) {
                    cleanTexts.push(txt);
                  }
                }
              }

              if (cleanTexts.length > 0) {
                setLiveParagraphs(cleanTexts);
              }
            })
            .catch(() => {})
            .finally(() => {
              setFetchingBody(false);
            });
        } else {
          setFetchingBody(false);
        }
      }
    }
  }, [isOpen, article]);

  if (!isOpen || !article) return null;

  const handleClose = () => {
    setAnimate(false);
    setTimeout(onClose, 240);
  };

  const rawParas = liveParagraphs.length > 0
    ? liveParagraphs
    : article.sport && article.paragraphs?.length
    ? article.paragraphs
    : article.paragraphs && article.paragraphs.length > 0
    ? article.paragraphs.map(cleanText).filter((p) => !isAdOrNoiseParagraph(p))
    : article.snippet && !isAdOrNoiseParagraph(article.snippet)
    ? [cleanText(article.snippet)]
    : [];

  // The news pipeline stores the complete article; show all of it.
  const paragraphs = rawParas;

  return (
    <div
      className={`mf-sheet-overlay ${animate ? 'mf-sheet-overlay--active' : ''}`}
      onClick={handleClose}
      style={{ zIndex: 1100, backdropFilter: 'blur(12px)' }}
    >
      <div
        className={`mf-sheet mf-news-reader ${animate ? 'mf-sheet--active' : ''}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={article.title}
        style={{
          maxWidth: '780px',
          width: '100%',
          maxHeight: '90vh',
          display: 'flex',
          flexDirection: 'column',
          margin: '0 auto',
          background: '#0d1322',
          border: '1px solid rgba(255, 255, 255, 0.1)',
          borderRadius: '24px',
          boxShadow: '0 25px 60px rgba(0,0,0,0.8)',
          overflow: 'hidden',
        }}
      >
        <div className="mf-sheet__handle" />

        {/* Reader Top Header Bar */}
        <div
          className="mf-sheet__header"
          style={{
            padding: '16px 24px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <span
              style={{
                fontSize: '0.75rem',
                fontWeight: 800,
                textTransform: 'uppercase',
                letterSpacing: '0.05em',
                padding: '4px 12px',
                borderRadius: '20px',
                background: article.sourceColor || '#3ee9a0',
                color: '#0d1322',
              }}
            >
              {article.source}
            </span>
            <span style={{ fontSize: '0.85rem', color: '#94a3b8' }}>
              {formatRelativeTime(article.pubDate, lang)}
            </span>
          </div>

          <button
            className="mf-sheet__close"
            onClick={handleClose}
            aria-label={lang === 'pt' ? 'Fechar Leitor' : 'Close Reader'}
          >
            ✕
          </button>
        </div>

        {/* Scrollable Article Content Body */}
        <div
          className="mf-sheet__body"
          style={{
            padding: '24px 28px 36px',
            overflowY: 'auto',
            display: 'flex',
            flexDirection: 'column',
            gap: '20px',
          }}
        >
          {/* Article Headline */}
          <h1
            style={{
              fontSize: '1.75rem',
              fontWeight: 800,
              lineHeight: 1.3,
              color: '#ffffff',
              fontFamily: "'Outfit', sans-serif",
              letterSpacing: '-0.02em',
              margin: 0,
            }}
          >
            {article.title}
          </h1>

          {/* Article Featured Hero Image */}
          {article.image && (
            <div
              style={{
                width: '100%',
                maxHeight: '380px',
                borderRadius: '16px',
                overflow: 'hidden',
                background: '#070b14',
              }}
            >
              <img
                src={article.image}
                alt={article.title}
                referrerPolicy="no-referrer"
                style={{
                  width: '100%',
                  height: '100%',
                  objectFit: 'cover',
                  display: 'block',
                }}
              />
            </div>
          )}

          {/* Article Body Paragraphs */}
          <div
            style={{
              display: 'flex',
              flexDirection: 'column',
              gap: '16px',
              fontSize: '1.05rem',
              lineHeight: 1.7,
              color: '#cbd5e1',
              fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, sans-serif",
            }}
          >
            {paragraphs.length > 0 &&
              paragraphs.map((p, idx) => (
                <p key={idx} style={{ margin: 0 }}>
                  {p}
                </p>
              ))}

            {fetchingBody && (
              <div
                style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '10px',
                  color: '#3ee9a0',
                  fontSize: '0.9rem',
                  fontWeight: 600,
                  marginTop: '8px',
                }}
              >
                <span
                  style={{
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    background: '#3ee9a0',
                    boxShadow: '0 0 10px #3ee9a0',
                  }}
                />
                {lang === 'pt' ? 'A carregar mais parágrafos do artigo…' : 'Loading full article paragraphs…'}
              </div>
            )}

            {!fetchingBody && paragraphs.length === 0 && (
              <div
                style={{
                  padding: '24px',
                  borderRadius: '16px',
                  background: 'rgba(255, 255, 255, 0.03)',
                  border: '1px solid rgba(255, 255, 255, 0.08)',
                  textAlign: 'center',
                  margin: '12px 0',
                }}
              >
                <p style={{ fontSize: '1rem', color: '#94a3b8', margin: '0 0 16px 0' }}>
                  {lang === 'pt'
                    ? 'O texto completo do artigo não pôde ser carregado na pré-visualização rápida.'
                    : 'Full article text is unavailable in fast preview.'}
                </p>
                {article.link && (
                  <a
                    href={article.link}
                    target="_blank"
                    rel="noopener noreferrer"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '8px',
                      padding: '12px 20px',
                      borderRadius: '12px',
                      background: article.sourceColor || '#3ee9a0',
                      color: '#0d1322',
                      fontWeight: 700,
                      textDecoration: 'none',
                    }}
                  >
                    {lang === 'pt' ? `Ler artigo original em ${article.source}` : `Read original article on ${article.source}`} ↗
                  </a>
                )}
              </div>
            )}

            {/* Direct Link Banner below paragraphs */}
            {paragraphs.length > 0 && article.link && (
              <div style={{ marginTop: '16px', paddingTop: '16px', borderTop: '1px solid rgba(255, 255, 255, 0.08)' }}>
                <a
                  href={article.link}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '8px',
                    fontSize: '0.9rem',
                    fontWeight: 700,
                    color: article.sourceColor || '#3ee9a0',
                    textDecoration: 'none',
                  }}
                >
                  {lang === 'pt' ? `Ler notícia completa em ${article.source}` : `Read full article on ${article.source}`} ↗
                </a>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
