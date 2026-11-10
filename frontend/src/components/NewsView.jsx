import { useState, useEffect, useMemo } from 'react';
import NewsCard from './NewsCard';
import NewsReaderModal from './NewsReaderModal';
import { articleMatchesTeams } from '../utils/preferences';
import { SPORT_ICONS } from './SportTabs';

const NEWS_SPORT_LABELS = {
  en: { Futebol: 'Football', Futsal: 'Futsal', Basquetebol: 'Basketball', Andebol: 'Handball', 'Hóquei em Patins': 'Roller hockey',
    Voleibol: 'Volleyball', Ténis: 'Tennis', Ciclismo: 'Cycling', Motores: 'Motorsport', Atletismo: 'Athletics', 'Outras modalidades': 'Other sports' },
};

export default function NewsView({
  lang = 'pt',
  personalized = false,
  favoriteTeams = [],
  searchQuery = '',
  activeSource = 'all',
  onAvailableSourcesChange = () => {},
}) {
  const [articles, setArticles] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [selectedArticle, setSelectedArticle] = useState(null);
  const [activeSport, setActiveSport] = useState('Futebol');
  const [onlyMine, setOnlyMine] = useState(false);
  const mineOnly = personalized && onlyMine && favoriteTeams.length > 0;
  const latestPublication = useMemo(() => Math.max(0, ...articles.map(article => Date.parse(article.pubDate) || 0)), [articles]);

  useEffect(() => {
    async function loadNews() {
      try {
        setLoading(true);
        const baseUrl = import.meta.env.BASE_URL || '/';
        let res;
        // The FastAPI server only exists in local development; the published site is static.
        if (import.meta.env.DEV) {
          try {
            const api = await fetch('/api/news');
            if (api.ok && api.headers.get('content-type')?.includes('application/json')) res = api;
          } catch {}
        }
        if (!res) res = await fetch(`${baseUrl}news.json?t=${Date.now()}`);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const data = await res.json();
        if (!Array.isArray(data)) throw new Error('Invalid news archive');
        setArticles(data);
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
      if (mineOnly && !articleMatchesTeams(art, favoriteTeams)) continue;
      if (activeSport !== 'all' && art.sport !== activeSport) continue;
      const id = (art.sourceId || art.source || '').toLowerCase().replace(/[^a-z0-9]/g, '');
      const name = art.source || id;
      if (id && !map.has(id)) {
        map.set(id, { id, name, color: art.sourceColor || '#3ee9a0', count: 1 });
      } else if (id && map.has(id)) {
        map.get(id).count += 1;
      }
    }
    return Array.from(map.values()).sort((a, b) => b.count - a.count);
  }, [articles, mineOnly, favoriteTeams, activeSport]);

  // Sports present in the news, football first, then by number of stories.
  const sportCounts = useMemo(() => {
    const counts = {};
    for (const art of articles) if (art.sport) counts[art.sport] = (counts[art.sport] || 0) + 1;
    return counts;
  }, [articles]);
  const newsSports = Object.keys(sportCounts).sort((a, b) =>
    (b === 'Futebol') - (a === 'Futebol') || sportCounts[b] - sportCounts[a] || a.localeCompare(b, 'pt'));

  useEffect(() => {
    if (onAvailableSourcesChange) {
      onAvailableSourcesChange(availableSources);
    }
  }, [availableSources, onAvailableSourcesChange]);

  const filteredArticles = useMemo(() => {
    const now = Date.now();

    const BETTING_KEYWORDS = [
      'betano', 'solverde', 'betclic', 'bwin', 'placard', 'estoril sol', 'esc online',
      'luckia', 'leovegas', 'pokerstars', 'bacana', 'casinoportugal', '888casino',
      '888.pt', 'moosh', 'bet365', 'betfair', '1xbet', 'casino', 'casinos',
      'mercados de aposta', 'mercado de apostas', 'casa de apostas', 'casas de apostas',
      'jogos de casino', 'slots', 'roleta', 'blackjack', 'poker', 'freebets', 'free bets',
      'bónus de boas-vindas', 'odds', 'odd', 'bookmaker', 'gambling', 'betting'
    ];

    return articles.filter((art) => {
      if (mineOnly && !articleMatchesTeams(art, favoriteTeams)) return false;
      if (activeSport !== 'all' && art.sport !== activeSport) return false;
      // Casino & betting guardrail for old-format articles; the news pipeline already
      // rejects promotion with whole-word rules (this substring list would also drop
      // ordinary words containing "odd").
      const fullText = `${art.title || ''} ${art.snippet || ''} ${art.link || ''} ${art.image || ''}`.toLowerCase();
      if (!art.sport && BETTING_KEYWORDS.some((kw) => fullText.includes(kw))) {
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

      // Keep the last successful archive visible during source outages. Show its real date.
      if (art.pubDate) {
        const pubTime = new Date(art.pubDate).getTime();
        if (isNaN(pubTime) || pubTime > now + 3600000) {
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
  }, [articles, activeSource, searchQuery, mineOnly, favoriteTeams, activeSport]);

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

      {newsSports.length > 0 && (
        <div className="mf-sport-rail" aria-label={lang === 'pt' ? 'Desporto das notícias' : 'News sport'} style={{ marginBottom: 16 }}>
          {newsSports.map((sport) => (
            <button key={sport} type="button" className={sport === activeSport ? 'is-active' : ''}
              aria-pressed={sport === activeSport} onClick={() => setActiveSport(sport)}>
              <span aria-hidden="true">{SPORT_ICONS[sport] || '🏅'}</span>{NEWS_SPORT_LABELS[lang]?.[sport] || sport}
              <span style={{ opacity: 0.6, marginLeft: 6 }}>{sportCounts[sport]}</span>
            </button>
          ))}
          <button type="button" className={activeSport === 'all' ? 'is-active' : ''} aria-pressed={activeSport === 'all'} onClick={() => setActiveSport('all')}>
            {lang === 'pt' ? 'Todos' : 'All'}<span style={{ opacity: 0.6, marginLeft: 6 }}>{articles.length}</span>
          </button>
        </div>
      )}
      {personalized && favoriteTeams.length > 0 && (
        <label style={{ display: 'inline-flex', alignItems: 'center', gap: 8, marginBottom: 16, cursor: 'pointer' }}>
          <input type="checkbox" checked={onlyMine} onChange={(e) => setOnlyMine(e.target.checked)} />
          {lang === 'pt' ? `Só notícias das minhas equipas (${favoriteTeams.join(', ')})` : `Only news about my teams (${favoriteTeams.join(', ')})`}
        </label>
      )}
      {!loading && latestPublication > 0 && Date.now() - latestPublication > 48 * 3600000 && <p className="news-archive-notice" role="status">{lang === 'pt' ? 'A atualização das fontes está atrasada. A mostrar o último arquivo disponível, com as datas originais.' : 'Source updates are delayed. Showing the last available archive with its original dates.'}</p>}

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
              : personalized && favoriteTeams.length === 0
              ? 'Seleciona equipas em Personalizar para criar o teu feed.'
              : personalized
              ? 'Ainda não há artigos destas equipas nesta fonte. Podes escolher Todas as fontes.'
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
