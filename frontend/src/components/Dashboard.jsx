/**
 * Dashboard — Main scoreboard layout.
 * Supports bilingual EN/PT switching, grouped sport sidebars, and timezone display.
 */
import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useMatches } from '../hooks/useMatches';
import DateGroup from './DateGroup';
import FilterBar, { isChannelCanalAberto } from './FilterBar';
import Loader from './Loader';
import { translateTeam, translateCompetition, matchMatchesQuery } from '../utils/translate';
import FilterBottomSheet from './FilterBottomSheet';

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

  // Redesign states
  const [searchQuery, setSearchQuery] = useState('');
  const [expandedSports, setExpandedSports] = useState({ Futebol: true });
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [isFilterSheetOpen, setIsFilterSheetOpen] = useState(false);
  const searchInputRef = useRef(null);

  // Starred matches state
  const [starredMatches, setStarredMatches] = useState(() => {
    try {
      const saved = localStorage.getItem('starred_matches');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  const toggleStar = useCallback((matchId) => {
    setStarredMatches((prev) => {
      const updated = prev.includes(matchId) 
        ? prev.filter(id => id !== matchId) 
        : [...prev, matchId];
      localStorage.setItem('starred_matches', JSON.stringify(updated));
      return updated;
    });
  }, []);

  // Toggle accordion sports categories
  const toggleSport = useCallback((sportName) => {
    setExpandedSports((prev) => ({
      ...prev,
      [sportName]: !prev[sportName],
    }));
  }, []);

  useEffect(() => {
    try {
      const host = window.location.hostname;
      const isLocal = host === 'localhost' || host === '127.0.0.1';
      setIsLocalhost(isLocal && !import.meta.env.PROD);
    } catch {
      setIsLocalhost(false);
    }
  }, []);

  // Search Ctrl+K / Cmd+K and Escape listeners
  useEffect(() => {
    const handleKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === 'Escape') {
        searchInputRef.current?.blur();
        setSearchQuery('');
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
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

  // Client-side search, channel filtering, and timezone-based date regrouping
  const filteredGroups = useMemo(() => {
    if (!sportMatchesData.groups) return [];

    // Flatten all matches first to re-group them cleanly by local timezone
    let matches = [];
    for (const group of sportMatchesData.groups) {
      for (const m of group.matches) {
        matches.push(m);
      }
    }

    // 1. Channel / Category Filter
    if (activeChannel) {
      if (activeChannel === 'CanalAberto') {
        matches = matches.filter((m) =>
          m.channels.some((ch) => isChannelCanalAberto(ch))
        );
      } else {
        matches = matches.filter((m) => m.competition === activeChannel);
      }
    }

    // 2. Search Query Filter
    if (searchQuery.trim()) {
      matches = matches.filter((m) => matchMatchesQuery(m, searchQuery, lang));
    }

    // 3. Regroup matches by local date in selected timezone
    const groupsMap = {};
    for (const m of matches) {
      const dateStr = new Date(m.kickoff_time).toLocaleDateString('en-CA', {
        timeZone: timezone,
      });
      if (!groupsMap[dateStr]) {
        groupsMap[dateStr] = [];
      }
      groupsMap[dateStr].push(m);
    }

    const sortedDates = Object.keys(groupsMap).sort();
    return sortedDates.map((date) => ({
      date,
      matches: groupsMap[date].sort((a, b) => new Date(a.kickoff_time) - new Date(b.kickoff_time)),
    }));
  }, [sportMatchesData, activeChannel, searchQuery, lang, timezone]);

  // Pinned/Favorites Priority Group
  const starredGroup = useMemo(() => {
    if (!data?.groups || starredMatches.length === 0) return null;

    let matches = [];
    for (const group of data.groups) {
      for (const m of group.matches) {
        if (starredMatches.includes(m.id)) {
          if (m.sport === activeTab.sport && m.gender === activeTab.gender) {
            matches.push(m);
          }
        }
      }
    }

    // Apply Active Channel Filter
    if (activeChannel) {
      if (activeChannel === 'CanalAberto') {
        matches = matches.filter((m) =>
          m.channels.some((ch) => isChannelCanalAberto(ch))
        );
      } else {
        matches = matches.filter((m) => m.competition === activeChannel);
      }
    }

    // Apply Search Query Filter
    if (searchQuery.trim()) {
      matches = matches.filter((m) => matchMatchesQuery(m, searchQuery, lang));
    }

    if (matches.length === 0) return null;
    return {
      date: 'starred',
      matches: matches
    };
  }, [data, starredMatches, activeTab, activeChannel, searchQuery, lang]);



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
    setSidebarOpen(false); // Close sidebar on mobile drawer selection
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
    <div className={`layout-container ${sidebarOpen ? 'sidebar--open' : ''}`}>
      {sidebarOpen && (
        <div className="sidebar-backdrop" onClick={() => setSidebarOpen(false)} />
      )}
      {/* Sidebar Navigation Panel */}
      <aside className="sidebar">
        <div className="sidebar__header">
          <button 
            className="sidebar__hamburger" 
            aria-label="Menu"
            onClick={() => setSidebarOpen(prev => !prev)}
          >
            ☰
          </button>
          <span className="sidebar__logo">MATCH FINDER</span>
          
          {/* Mobile-only header actions */}
          <div className="sidebar__header-actions">
            <a 
              className="sidebar__header-donate-btn-text"
              href="https://buymeacoffee.com/match_finder"
              target="_blank"
              rel="noopener noreferrer"
            >
              APOIAR 💛
            </a>
          </div>
        </div>
        
        {/* Desktop Sidebar: Grouped display with subcategories (Accordions) */}
        <div className="sidebar__desktop-content">
          <div className="sidebar__section-title">{t('sports')}</div>
          {Object.entries(sportGroups).map(([sportName, items]) => {
            const isExpanded = !!expandedSports[sportName];
            return (
              <div key={sportName} className="sidebar__group">
                <button 
                  className="sidebar__group-title-btn" 
                  onClick={() => toggleSport(sportName)}
                >
                  <span className="sidebar__group-icon">{SPORT_ICONS[sportName] || '🏆'}</span>
                  <span className="sidebar__group-name">
                    {sportName === 'Futebol' && lang === 'en' ? 'Football' : 
                     sportName === 'Futebol de Praia' && lang === 'en' ? 'Beach Soccer' : 
                     sportName}
                  </span>
                  <span className={`sidebar__group-chevron ${isExpanded ? 'sidebar__group-chevron--expanded' : ''}`}>
                    ▼
                  </span>
                </button>
                {isExpanded && (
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
                )}
              </div>
            );
          })}

          {/* Donation Box inside Sidebar */}
          <div className="sidebar__donate-box">
            <div className="sidebar__donate-box-title">
              <span>💛</span> {lang === 'pt' ? 'Apoia o Match Finder' : 'Support Match Finder'}
            </div>
            <p className="sidebar__donate-box-desc">
              {lang === 'pt' ? 'Ajuda-nos a manter este projeto gratuito para todos.' : 'Help us keep this project free for everyone.'}
            </p>
            <a 
              className="sidebar__donate-box-btn"
              href="https://buymeacoffee.com/match_finder"
              target="_blank"
              rel="noopener noreferrer"
            >
              {lang === 'pt' ? 'APOIAR' : 'DONATE'}
            </a>
          </div>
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

          {/* Search bar in the center */}
          <div className="navbar__search-container">
            <span className="navbar__search-icon">🔍</span>
            <input 
              ref={searchInputRef}
              type="text" 
              className="navbar__search-input" 
              placeholder={lang === 'pt' ? "Procurar competições, equipas ou canais..." : "Search leagues, teams or channels..."}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button className="navbar__search-clear" onClick={() => setSearchQuery('')} aria-label="Clear search">
                ✕
              </button>
            )}
            <span className="navbar__search-shortcut">⌘ K</span>
          </div>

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
            <button 
              className="navbar__lang-btn" 
              onClick={() => setLang((l) => (l === 'pt' ? 'en' : 'pt'))}
            >
              {lang === 'pt' ? 'EN' : 'PT'}
            </button>
          </div>
        </header>

        <main className="main" id="dashboard">
          {/* Main header row with timezone */}
          {data && (
            <div className="main-panel__header-row">
              <h1 className="main-panel__title">{navTitle}</h1>
              <span className="main-panel__timezone">
                {lang === 'pt' ? 'Fuso horário' : 'Timezone'}: {timezone.replace(/_/g, ' ')}
              </span>
            </div>
          )}

          {/* Mobile-only Search Input */}
          <div className="mobile-search">
            <span className="mobile-search__icon">🔍</span>
            <input 
              type="text" 
              className="mobile-search__input" 
              placeholder={lang === 'pt' ? "Procurar equipas, ligas, canais..." : "Search teams, leagues, channels..."}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
            />
            {searchQuery && (
              <button className="mobile-search__clear" onClick={() => setSearchQuery('')} aria-label="Clear search">
                ✕
              </button>
            )}
            <button 
              className={`mobile-search__filter-btn ${activeChannel ? 'mobile-search__filter-btn--active' : ''}`}
              onClick={() => setIsFilterSheetOpen(true)}
              aria-label="Toggle filters"
            >
              🎛️
            </button>
          </div>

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

          {/* Priority Starred Matches Group */}
          {starredGroup && (
            <DateGroup 
              group={starredGroup} 
              timezone={timezone} 
              lang={lang}
              starredMatches={starredMatches}
              onToggleStar={toggleStar}
            />
          )}

          {/* Lists groups by date */}
          {filteredGroups.length > 0 ? (
            filteredGroups.map((group) => (
              <DateGroup 
                key={group.date} 
                group={group} 
                timezone={timezone} 
                lang={lang}
                starredMatches={starredMatches}
                onToggleStar={toggleStar}
              />
            ))
          ) : (
            !loading && !starredGroup && (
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

      <FilterBottomSheet
        isOpen={isFilterSheetOpen}
        onClose={() => setIsFilterSheetOpen(false)}
        activeChannel={activeChannel}
        onChannelFilter={setActiveChannel}
        matchCount={sportMatchesData.total}
        canalAbertoCount={canalAbertoCount}
        competitions={competitions}
        competitionCounts={competitionCounts}
        lang={lang}
      />

    </div>
  );
}
