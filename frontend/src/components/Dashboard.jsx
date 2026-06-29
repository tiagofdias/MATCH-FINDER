/**
 * Dashboard — Main scoreboard layout.
 * Supports bilingual EN/PT switching, grouped sport sidebars, and timezone display.
 */
import { useState, useMemo, useEffect, useCallback } from 'react';
import { useMatches } from '../hooks/useMatches';
import DateGroup from './DateGroup';
import FilterBar, { isChannelCanalAberto } from './FilterBar';
import Loader from './Loader';

const SPORT_ICONS = {
  Futebol: '⚽',
  Futsal: '🥅',
  Basquetebol: '🏀',
  Andebol: '🤾',
  'Hóquei': '🏑',
  Voleibol: '🏐',
  Rugby: '🏉',
  'Futebol de Praia': '🏖️',
};

const TRANSLATIONS = {
  pt: {
    sports: 'Desportos',
    all: 'Todos',
    freeToAir: 'Canal Aberto',
    friendlyMatch: 'Jogo Particular',
    noMatches: 'Sem jogos agendados',
    removeFilter: 'Experimenta remover o filtro para ver todos os jogos disponíveis.',
    waitUpdate: 'Aguarde pela próxima atualização automática de dados.',
    errorLoading: 'Erro ao carregar jogos',
    retry: 'Tentar novamente',
    timezone: 'Fuso Horário',
    men: 'Masculino',
    women: 'Feminino',
    menLabel: 'Masculino',
    womenLabel: 'Feminino',
  },
  en: {
    sports: 'Sports',
    all: 'All',
    freeToAir: 'Free-to-Air',
    friendlyMatch: 'Friendly Match',
    noMatches: 'No matches scheduled',
    removeFilter: 'Try removing the filter to see all scheduled matches.',
    waitUpdate: 'Wait for the next automatic data update.',
    errorLoading: 'Error loading matches',
    retry: 'Try again',
    timezone: 'Timezone',
    men: 'Men\'s',
    women: 'Women\'s',
    menLabel: 'Men',
    womenLabel: 'Women',
  }
};

export default function Dashboard() {
  const { data, loading, error, refetch, triggerScrape } = useMatches();
  const [activeChannel, setActiveChannel] = useState(null);
  const [activeTab, setActiveTab] = useState({ sport: 'Futebol', gender: 'Masculino' });
  const [isLocalhost, setIsLocalhost] = useState(false);
  const [scraping, setScraping] = useState(false);

  useEffect(() => {
    try {
      const host = window.location.hostname;
      setIsLocalhost(host === 'localhost' || host === '127.0.0.1');
    } catch {
      setIsLocalhost(false);
    }
  }, []);

  const handleScrape = useCallback(async () => {
    if (scraping) return;
    setScraping(true);
    await triggerScrape();
    setScraping(false);
  }, [scraping, triggerScrape]);
  
  // Language state PT/EN
  const [lang, setLang] = useState(() => {
    try {
      const browserLang = navigator.language || navigator.userLanguage;
      return browserLang.startsWith('pt') ? 'pt' : 'en';
    } catch {
      return 'pt';
    }
  });

  const t = useCallback((key) => {
    return TRANSLATIONS[lang]?.[key] || key;
  }, [lang]);

  const [timezone, setTimezone] = useState(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      return 'Europe/Lisbon';
    }
  });

  // Localized date string based on lang state
  const dateStr = useMemo(() => {
    const now = new Date();
    const locale = lang === 'pt' ? 'pt-PT' : 'en-US';
    const formatted = now.toLocaleDateString(locale, {
      weekday: 'long',
      day: 'numeric',
      month: 'long',
    });
    return formatted.charAt(0).toUpperCase() + formatted.slice(1);
  }, [lang]);

  useEffect(() => {
    async function detectLocation() {
      try {
        const res = await fetch('https://ipapi.co/json/');
        if (res.ok) {
          const info = await res.json();
          if (info.timezone) {
            setTimezone(info.timezone);
          }
          if (info.country_code) {
            const code = info.country_code.toUpperCase();
            setLang((code === 'PT' || code === 'BR') ? 'pt' : 'en');
          }
        }
      } catch (err) {
        console.warn('Failed to detect timezone/location via IP, falling back to browser:', err);
      }
    }
    detectLocation();
  }, []);

  // Extract unique active sports + genders dynamically from the matches payload
  const sportTabs = useMemo(() => {
    if (!data?.groups) return [{ sport: 'Futebol', gender: 'Masculino', label: 'Futebol Masculino' }];

    const map = new Map();
    // Default always present
    map.set('Futebol-Masculino', { sport: 'Futebol', gender: 'Masculino', label: 'Futebol Masculino' });

    for (const group of data.groups) {
      for (const match of group.matches) {
        if (match.sport && match.gender) {
          const key = `${match.sport}-${match.gender}`;
          if (!map.has(key)) {
            const label = `${match.sport} ${match.gender}`;
            map.set(key, { sport: match.sport, gender: match.gender, label });
          }
        }
      }
    }
    return Array.from(map.values()).sort((a, b) => {
      if (a.sport === 'Futebol' && b.sport !== 'Futebol') return -1;
      if (a.sport !== 'Futebol' && b.sport === 'Futebol') return 1;
      return a.label.localeCompare(b.label);
    });
  }, [data]);

  // Group sport tabs by sport name for desktop navigation subcategories
  const sportGroups = useMemo(() => {
    const groups = {};
    for (const tab of sportTabs) {
      if (!groups[tab.sport]) {
        groups[tab.sport] = [];
      }
      groups[tab.sport].push(tab);
    }
    return groups;
  }, [sportTabs]);

  // Reset if activeTab is not in sportTabs
  useEffect(() => {
    if (sportTabs.length > 0) {
      const exists = sportTabs.some(t => t.sport === activeTab.sport && t.gender === activeTab.gender);
      if (!exists) {
        setActiveTab({ sport: 'Futebol', gender: 'Masculino' });
      }
    }
  }, [sportTabs, activeTab]);

  // Filter matches by sport and gender first
  const sportMatchesData = useMemo(() => {
    if (!data?.groups) return { total: 0, groups: [] };

    const groups = data.groups
      .map((group) => ({
        ...group,
        matches: group.matches.filter(
          (m) => m.sport === activeTab.sport && m.gender === activeTab.gender
        ),
      }))
      .filter((group) => group.matches.length > 0);

    const total = groups.reduce((sum, g) => sum + g.matches.length, 0);
    return { total, groups };
  }, [data, activeTab]);

  // Client-side channel/category filtering for instant response
  const filteredGroups = useMemo(() => {
    if (!sportMatchesData.groups) return [];
    if (!activeChannel) return sportMatchesData.groups;

    if (activeChannel === 'CanalAberto') {
      return sportMatchesData.groups
        .map((group) => ({
          ...group,
          matches: group.matches.filter((m) =>
            m.channels.some((ch) => isChannelCanalAberto(ch))
          ),
        }))
        .filter((group) => group.matches.length > 0);
    }

    return sportMatchesData.groups
      .map((group) => ({
        ...group,
        matches: group.matches.filter((m) => m.competition === activeChannel),
      }))
      .filter((group) => group.matches.length > 0);
  }, [sportMatchesData, activeChannel]);

  // Extract unique competition names dynamically
  const competitions = useMemo(() => {
    const comps = new Set();
    for (const group of sportMatchesData.groups) {
      for (const match of group.matches) {
        if (match.competition) {
          comps.add(match.competition);
        }
      }
    }
    return Array.from(comps).sort();
  }, [sportMatchesData]);

  // Count matches per competition dynamically
  const competitionCounts = useMemo(() => {
    const counts = {};
    for (const group of sportMatchesData.groups) {
      for (const match of group.matches) {
        if (match.competition) {
          counts[match.competition] = (counts[match.competition] || 0) + 1;
        }
      }
    }
    return counts;
  }, [sportMatchesData]);

  // Count matches available on free-to-air channels
  const canalAbertoCount = useMemo(() => {
    return sportMatchesData.groups.reduce(
      (sum, g) =>
        sum +
        g.matches.filter((m) =>
          m.channels.some((ch) => isChannelCanalAberto(ch))
        ).length,
      0
    );
  }, [sportMatchesData]);

  // Handle Tab Switch
  const handleTabSwitch = useCallback((tab) => {
    setActiveTab({ sport: tab.sport, gender: tab.gender });
    setActiveChannel(null); // Reset filters
  }, []);

  // Display title text
  const navTitle = useMemo(() => {
    const sportName = activeTab.sport === 'Futebol' && lang === 'en' ? 'Football' : 
                      activeTab.sport === 'Futebol de Praia' && lang === 'en' ? 'Beach Soccer' : 
                      activeTab.sport;
    const genderLabel = activeTab.gender === 'Masculino' ? t('men') : t('women');
    return `${sportName} ${genderLabel}`;
  }, [activeTab, lang, t]);

  // Error state
  if (error && !data) {
    return (
      <div className="error-state">
        <span className="error-state__icon">⚠️</span>
        <h2 className="error-state__title">{t('errorLoading')}</h2>
        <p className="error-state__desc">{error}</p>
        <button className="error-state__retry" onClick={refetch}>
          {t('retry')}
        </button>
      </div>
    );
  }

  return (
    <div className="layout-container">
      {/* Sidebar Navigation Panel */}
      <aside className="sidebar">
        <div className="sidebar__header">
          <span className="sidebar__logo">MATCH FINDER</span>
          
          {/* Mobile-only header actions (Top-Right on Mobile) */}
          <div className="sidebar__header-actions">
            <a 
              className="sidebar__header-donate-btn"
              href="https://buymeacoffee.com/match_finder"
              target="_blank"
              rel="noopener noreferrer"
              title={lang === 'pt' ? 'Apoiar o projeto' : 'Support the project'}
            >
              ☕
            </a>
            <button 
              className="sidebar__header-lang-btn" 
              onClick={() => setLang((l) => (l === 'pt' ? 'en' : 'pt'))}
            >
              {lang === 'pt' ? 'EN' : 'PT'}
            </button>
          </div>
        </div>
        
        {/* Desktop Sidebar: Grouped display with subcategories */}
        <div className="sidebar__desktop-content">
          <div className="sidebar__section-title">{t('sports')}</div>
          {Object.entries(sportGroups).map(([sportName, items]) => (
            <div key={sportName} className="sidebar__group">
              <div className="sidebar__group-title">
                <span>{SPORT_ICONS[sportName] || '🏆'}</span>
                {sportName === 'Futebol' && lang === 'en' ? 'Football' : 
                 sportName === 'Futebol de Praia' && lang === 'en' ? 'Beach Soccer' : 
                 sportName}
              </div>
              <div className="sidebar__group-items">
                {items.map((tab) => {
                  const isActive = activeTab.sport === tab.sport && activeTab.gender === tab.gender;
                  return (
                    <button
                      key={`${tab.sport}-${tab.gender}`}
                      className={`sidebar__sub-btn ${isActive ? 'sidebar__sub-btn--active' : ''}`}
                      onClick={() => handleTabSwitch(tab)}
                    >
                      {tab.gender === 'Masculino' ? t('menLabel') : t('womenLabel')}
                    </button>
                  );
                })}
              </div>
            </div>
          ))}
        </div>

        {/* Mobile/Tablet: Flat horizontal list scroll display */}
        <div className="sidebar__mobile-content">
          {sportTabs.map((tab) => {
            const isActive = activeTab.sport === tab.sport && activeTab.gender === tab.gender;
            const tabLabel = `${tab.sport === 'Futebol' && lang === 'en' ? 'Football' : 
                              tab.sport === 'Futebol de Praia' && lang === 'en' ? 'Beach Soccer' : 
                              tab.sport} ${tab.gender === 'Masculino' ? t('men') : t('women')}`;
            return (
              <button
                key={`${tab.sport}-${tab.gender}`}
                className={`sidebar__btn ${isActive ? 'sidebar__btn--active' : ''}`}
                onClick={() => handleTabSwitch(tab)}
              >
                <span>{SPORT_ICONS[tab.sport] || '🏆'}</span>
                {tabLabel}
              </button>
            );
          })}
        </div>
      </aside>

      {/* Main Content panel */}
      <div className="main-panel">
        <header className="navbar">
          <div className="navbar__title">{navTitle}</div>
          <div className="navbar__meta">
            {isLocalhost && (
              <button 
                className="navbar__lang-btn" 
                onClick={handleScrape}
                disabled={scraping || loading}
              >
                {scraping ? (lang === 'pt' ? 'A Atualizar...' : 'Updating...') : (lang === 'pt' ? 'Atualizar' : 'Update')}
              </button>
            )}
            <a 
              className="navbar__donate-btn"
              href="https://buymeacoffee.com/match_finder"
              target="_blank"
              rel="noopener noreferrer"
              title={lang === 'pt' ? 'Apoiar o projeto' : 'Support the project'}
            >
              <span>☕</span>
              <span>{lang === 'pt' ? 'Apoiar' : 'Donate'}</span>
            </a>
            <button 
              className="navbar__lang-btn" 
              onClick={() => setLang((l) => (l === 'pt' ? 'en' : 'pt'))}
            >
              {lang === 'pt' ? 'EN' : 'PT'}
            </button>
            <span className="navbar__date">{dateStr}</span>
          </div>
        </header>

        <main className="main" id="dashboard">
          {/* Timezone only summary row */}
          {data && (
            <div className="meta-summary">
              <div className="meta-summary__item" title="Fuso horário local">
                <span className="meta-summary__label">{t('timezone')}:</span>
                <span className="meta-summary__value">
                  {timezone.replace(/_/g, ' ')}
                </span>
              </div>
            </div>
          )}

          {/* Filter Bar */}
          <FilterBar
            activeChannel={activeChannel}
            onChannelFilter={setActiveChannel}
            matchCount={sportMatchesData.total}
            canalAbertoCount={canalAbertoCount}
            competitions={competitions}
            competitionCounts={competitionCounts}
            lang={lang}
          />

          {/* Skeletons Loader */}
          {loading && !data && <Loader />}

          {/* Lists groups by date */}
          {filteredGroups.length > 0 ? (
            filteredGroups.map((group) => (
              <DateGroup 
                key={group.date} 
                group={group} 
                timezone={timezone} 
                lang={lang}
              />
            ))
          ) : (
            !loading && (
              <div className="empty-state">
                <span className="empty-state__icon">📺</span>
                <h2 className="empty-state__title">
                  {activeChannel
                    ? `${t('noMatches')} (${activeChannel === 'CanalAberto' ? t('freeToAir') : activeChannel})`
                    : t('noMatches')}
                </h2>
                <p className="empty-state__desc">
                  {activeChannel ? t('removeFilter') : t('waitUpdate')}
                </p>
              </div>
            )
          )}
        </main>
      </div>
    </div>
  );
}
