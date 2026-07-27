import { useState, useEffect, useMemo } from 'react';
import NewsCard from './NewsCard';
import NewsReaderModal from './NewsReaderModal';

export default function NewsView({
  lang = 'pt',
  searchQuery = '',
  activeSource = 'all',
  onAvailableSourcesChange = () => {},
}) {
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedArticle, setSelectedArticle] = useState(null);

  useEffect(() => {
    async function loadNews() {
      try {
        setLoading(true);
        const baseUrl = import.meta.env.BASE_URL || '/';
        const res = await fetch(`${baseUrl}news.json?t=${Date.now()}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        setArticles(data || []);
        setError(null);
      } catch (err) {
        console.error('Failed to load news.json:', err);
        setError(lang === 'pt' ? 'Erro ao carregar notícias.' : 'Failed to load news.');
      } finally {
        setLoading(false);
      }
    }
    loadNews();
  }, [lang]);

  // Compute unique sources present in the fetched articles data
  const availableSources = useMemo(() => {
    const map = new Map();
    for (const art of articles) {
      const id = (art.sourceId || art.source || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const name = art.source || id;
      if (id && !map.has(id)) {
        map.set(id, { id, name, color: art.sourceColor || '#3ee9a0', count: 1 });
      } else if (id && map.has(id)) {
        map.get(id).count += 1;
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [articles]);

  useEffect(() => {
    if (onAvailableSourcesChange) {
      onAvailableSourcesChange(availableSources);
    }
  }, [availableSources, onAvailableSourcesChange]);

  const filteredArticles = useMemo(() => {
    const now = Date.now();
    const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

    const BETTING_KEYWORDS = [
      'betano', 'solverde', 'betclic', 'bwin', 'placard', 'estoril sol', 'esc online',
      'luckia', 'leovegas', 'pokerstars', 'bacana', 'casinoportugal', '888casino',
      '888.pt', 'moosh', 'bet365', 'betfair', '1xbet', 'casino', 'casinos',
      'mercados de aposta', 'mercado de apostas', 'casa de apostas', 'casas de apostas',
      'jogos de casino', 'slots', 'roleta', 'blackjack', 'poker', 'freebets', 'free bets',
      'bónus de boas-vindas', 'odds', 'odd', 'bookmaker', 'gambling', 'betting'
    ];

    return articles.filter((art) => {
      // Casino & Betting Sponsor Filter Guardrail
      const fullText = `${art.title || ''} ${art.snippet || ''} ${art.link || ''} ${art.image || ''}`.toLowerCase();
      if (BETTING_KEYWORDS.some((kw) => fullText.includes(kw))) {
        return false;
      }

      // Paywall / Subscriber-only filter guardrail
      if (art.isPaywalled) return false;
      const titleLower = (art.title || '').toLowerCase();
      const urlLower = (art.link || '').toLowerCase();
      if (
        titleLower.includes('exclusivo') ||
        titleLower.includes('premium') ||
        titleLower.includes('assinante') ||
        urlLower.includes('/premium/') ||
        urlLower.includes('/exclusivo/') ||
        urlLower.includes('/opiniao/')
      ) {
        return false;
      }

      // Strict 24-hour publication window filter guardrail
      if (art.pubDate) {
        const pubTime = new Date(art.pubDate).getTime();
        if (isNaN(pubTime) || (now - pubTime) > TWENTY_FOUR_HOURS_MS || pubTime > now + 3600000) {
          return false;
        }
      }

      // Source filter
      if (activeSource && activeSource !== 'all') {
        const normSourceId = (art.sourceId || '').toLowerCase();
        if (normSourceId !== activeSource.toLowerCase()) {
          return false;
        }
      }
      // Search filter
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase();
        const titleMatch = art.title && art.title.toLowerCase().includes(query);
        const snippetMatch = art.snippet && art.snippet.toLowerCase().includes(query);
        const sourceMatch = art.source && art.source.toLowerCase().includes(query);
        return titleMatch || snippetMatch || sourceMatch;
      }
      return true;
    });
  }, [articles, activeSource, searchQuery]);

  return (
    <div className="news-view">
      <div className="news-header">
        <div className="news-header__title-group">
          <h2 className="news-header__title">
            📣 {lang === 'pt' ? 'Agregador de Notícias' : 'Sports News Feed'}
          </h2>
          <span className="news-header__count">
            {filteredArticles.length} {lang === 'pt' ? 'notícias' : 'articles'}
          </span>
        </div>
      </div>

      {loading && (
        <div className="news-skeleton-grid">
          {[1, 2, 3, 4, 5, 6].map((i) => (
            <div key={i} className="news-skel-card" />
          ))}
        </div>
      )}

      {error && !loading && (
        <div className="mf-error">
          <span className="mf-error__icon">⚠️</span>
          <h3 className="mf-error__title">{error}</h3>
        </div>
      )}

      {!loading && !error && filteredArticles.length === 0 && (
        <div className="mf-empty">
          <span className="mf-empty__icon">🗞️</span>
          <h3 className="mf-empty__title">
            {lang === 'pt' ? 'Nenhuma notícia encontrada' : 'No news articles found'}
          </h3>
          <p className="mf-empty__text">
            {searchQuery
              ? lang === 'pt'
                ? `Sem resultados para "${searchQuery}"`
                : `No results matching "${searchQuery}"`
              : lang === 'pt'
              ? 'Tente selecionar outra fonte na barra lateral.'
              : 'Try selecting another source in the sidebar.'}
          </p>
        </div>
      )}

      {!loading && !error && filteredArticles.length > 0 && (
        <div className="news-grid">
          {filteredArticles.map((article, idx) => (
            <NewsCard
              key={`${article.id}-${idx}`}
              article={article}
              lang={lang}
              onSelectArticle={(art) => setSelectedArticle(art)}
            />
          ))}
        </div>
      )}

      <NewsReaderModal
        article={selectedArticle}
        isOpen={!!selectedArticle}
        onClose={() => setSelectedArticle(null)}
        lang={lang}
      />
    </div>
  );
}
