/**
 * App — MATCH FINDER, rebuilt from scratch.
 * A modern, accessible sports-TV guide: bilingual (PT/EN), timezone-aware,
 * with a Matches view (live + by day) and a Favourites view.
 */
import { useState, useMemo, useEffect, useCallback, useRef } from 'react';
import { useMatches } from './hooks/useMatches';
import { matchMatchesQuery, sportLabel, genderLabel, translateCompetition, setCompetitionTranslations } from './utils/translate';
import { isChannelCanalAberto } from './utils/channels';
import { getMatchStatus } from './utils/matchUtils';
import { Capacitor } from '@capacitor/core';
import {
  requestNotificationPermission,
  checkNotificationPermission,
  registerNativeNotificationListener,
  scheduleMatchNotification,
  cancelMatchNotification,
  syncAllNotifications,
} from './utils/notifications';

import AppBar from './components/AppBar';
import Sidebar from './components/Sidebar';
import { SPORT_ICONS } from './components/SportTabs';
import SportSheet from './components/SportSheet';
import FilterSheet from './components/FilterSheet';
import BottomNav from './components/BottomNav';
import MobileSearch from './components/MobileSearch';
import MatchList from './components/MatchList';
import Skeleton from './components/Skeleton';
import EmptyState from './components/EmptyState';
import DateNavigator from './components/DateNavigator';
import NewspapersView from './components/NewspapersView';
import NewsView from './components/NewsView';
import LanguageModal from './components/LanguageModal';
import MatchOverview from './components/MatchOverview';
import Icon from './components/Icon';
import AccountPanel from './components/AccountPanel';
import useAccount from './hooks/useAccount';
import { isFavoriteMatch, isVisibleMatch } from './utils/preferences';

function groupByDate(matches, timezone) {
  const map = {};
  for (const m of matches) {
    const d = new Date(m.kickoff_time).toLocaleDateString('en-CA', { timeZone: timezone });
    if (!map[d]) map[d] = [];
    map[d].push(m);
  }
  return Object.keys(map)
    .sort((a, b) => a.localeCompare(b))
    .map((date) => ({
      date,
      matches: map[date].sort((a, b) => new Date(a.kickoff_time) - new Date(b.kickoff_time)),
    }));
}

export default function App() {
  const account = useAccount();
  const [accountOpen, setAccountOpen] = useState(false);
  const { data, loading, error, refetch, triggerScrape } = useMatches();

  const [lang, setLang] = useState(() => {
    try {
      return (navigator.language || 'pt').startsWith('pt') ? 'pt' : 'en';
    } catch {
      return 'pt';
    }
  });
  const [timezone, setTimezone] = useState(() => {
    try {
      return Intl.DateTimeFormat().resolvedOptions().timeZone;
    } catch {
      return 'Europe/Lisbon';
    }
  });

  const [activeTab, setActiveTab] = useState({ sport: 'Futebol', gender: 'Masculino' });
  const [activeCompetition, setActiveCompetition] = useState(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [view, setView] = useState('matches'); // 'matches' | 'favourites'
  const [activeNewspaper, setActiveNewspaper] = useState('a-bola');
  const [activeNewspaperCountry, setActiveNewspaperCountry] = useState('all');
  const [activeNewspaperCategory, setActiveNewspaperCategory] = useState('all');
  const [availableNewspapers, setAvailableNewspapers] = useState([]);
  const [availableNewspaperCountries, setAvailableNewspaperCountries] = useState([]);
  const [activeNewsSource, setActiveNewsSource] = useState('all');
  const [availableNewsSources, setAvailableNewsSources] = useState([]);
  useEffect(() => { setActiveNewsSource('all'); }, [account.user?.id, account.user?.demo, account.preferences.favoriteTeams]);
  const [filterSheetOpen, setFilterSheetOpen] = useState(false);
  const [sportSheetOpen, setSportSheetOpen] = useState(false);
  const [langModalOpen, setLangModalOpen] = useState(false);
  const [searchOpen, setSearchOpen] = useState(false);
  const [timeTrigger, setTimeTrigger] = useState(Date.now());
  const [selectedDate, setSelectedDate] = useState(null);
  const [toast, setToast] = useState(null);

  useEffect(() => {
    if (toast) {
      const timer = setTimeout(() => setToast(null), 4000);
      return () => clearTimeout(timer);
    }
  }, [toast]);

  useEffect(() => {
    if (data?.competition_translations) {
      setCompetitionTranslations(data.competition_translations);
    }
  }, [data]);

  useEffect(() => {
    const timer = setInterval(() => {
      setTimeTrigger(Date.now());
    }, 30000); // Trigger re-render every 30 seconds
    return () => clearInterval(timer);
  }, []);
  const [isDev, setIsDev] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const langManuallySet = useRef(false);

  const [starred, setStarred] = useState(() => {
    try {
      const saved = localStorage.getItem('starred_matches');
      return saved ? JSON.parse(saved) : [];
    } catch {
      return [];
    }
  });

  // Flat list of all matches in the feed
  const allMatches = useMemo(() => {
    if (!data?.groups) return [];
    const arr = [];
    for (const g of data.groups) {
      for (const m of g.matches) {
        arr.push(m);
      }
    }
    return arr;
  }, [data]);

  const displayStarred = useMemo(() => account.user
    ? allMatches.filter(match => isFavoriteMatch(match, account.preferences.favoriteTeams)).map(match => match.id)
    : starred, [allMatches, account.user, account.preferences.favoriteTeams, starred]);

  const toggleStar = useCallback((matchId) => {
    if (account.user) {
      setAccountOpen(true);
      setToast('Escolhe as tuas equipas em Personalizar. Os seus jogos aparecem automaticamente nos Favoritos.');
      document.querySelector('.account-panel')?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      return;
    }
    setStarred((prev) => {
      const isRemoving = prev.includes(matchId);
      const next = isRemoving
        ? prev.filter((id) => id !== matchId)
        : [...prev, matchId];
      localStorage.setItem('starred_matches', JSON.stringify(next));

      // Trigger side-effects and toast notifications asynchronously
      setTimeout(() => {
        if (isRemoving) {
          cancelMatchNotification(matchId);
          setToast(lang === 'pt' ? 'Removido dos favoritos' : 'Removed from favorites');
        } else {
          const foundMatch = allMatches.find((m) => m.id === matchId);
          if (foundMatch) {
            scheduleMatchNotification(foundMatch, lang);
            
            const checkPermissionAndInform = async () => {
              const hasPermission = await checkNotificationPermission();
              if (hasPermission) {
                setToast(
                  lang === 'pt'
                    ? 'Adicionado aos favoritos! Receberá uma notificação quando o jogo começar.'
                    : 'Added to favorites! You will receive a notification when the match starts.'
                );
              } else {
                setToast(
                  lang === 'pt'
                    ? 'Adicionado aos favoritos! Ative as permissões de notificação para receber avisos.'
                    : 'Added to favorites! Enable notification permissions to receive match start alerts.'
                );
              }
            };
            checkPermissionAndInform();
          }
        }
      }, 0);

      return next;
    });
  }, [allMatches, lang, account.user]);

  // Dev-only manual refresh
  useEffect(() => {
    try {
      const host = window.location.hostname;
      const local = host === 'localhost' || host === '127.0.0.1';
      setIsDev(local && !import.meta.env.PROD);
    } catch {
      setIsDev(false);
    }
  }, []);

  // Locale + timezone detection via IP
  useEffect(() => {
    async function detect() {
      try {
        const res = await fetch('https://ipapi.co/json/');
        if (!res.ok) return;
        const info = await res.json();
        if (info.timezone) setTimezone(info.timezone);
        if (info.country_code && !langManuallySet.current) {
          const code = info.country_code.toUpperCase();
          setLang(code === 'PT' || code === 'BR' ? 'pt' : 'en');
        }
      } catch (err) {
        console.warn('IP locale detection failed, using browser defaults:', err);
      }
    }
    detect();
  }, []);

  // Notification permissions & listener on startup
  useEffect(() => {
    requestNotificationPermission();
    registerNativeNotificationListener();
  }, []);

  // Sync scheduled notifications when matches, starred list, or language changes
  useEffect(() => {
    if (allMatches.length > 0) {
      syncAllNotifications(allMatches.filter(match => isVisibleMatch(match, account.preferences)), displayStarred, lang);
    }
  }, [allMatches, displayStarred, lang, account.preferences]);

  // Keyboard: Cmd/Ctrl+K focuses search, Escape clears/closes
  useEffect(() => {
    const onKey = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key === 'k') {
        e.preventDefault();
        const sidebarInput = document.getElementById('sidebar-search-input');
        if (sidebarInput) {
          sidebarInput.focus();
        } else {
          setSearchOpen(true);
        }
      } else if (e.key === 'Escape') {
        setFilterSheetOpen(false);
        setSportSheetOpen(false);
        setSearchOpen(false);
        document.getElementById('sidebar-search-input')?.blur();
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const handleRefresh = useCallback(async () => {
    if (refreshing) return;
    setRefreshing(true);
    await triggerScrape();
    setRefreshing(false);
  }, [refreshing, triggerScrape]);

  // Sports available per gender + the list of genders present in the data.
  const { availableGenders, sportsByGender } = useMemo(() => {
    const byGender = {};
    if (data?.groups) {
      for (const g of data.groups) {
        for (const m of g.matches) {
          if (isVisibleMatch(m, account.preferences) && m.sport && m.gender) {
            if (getMatchStatus(m.kickoff_time, m.status) !== 'finished') {
              (byGender[m.gender] ||= new Set()).add(m.sport);
            }
          }
        }
      }
    }
    // Always show both toggle options, plus any other gender present in the data.
    const genderSet = new Set(['Masculino', 'Feminino', ...Object.keys(byGender)]);
    const order = ['Masculino', 'Feminino'];
    const genders = Array.from(genderSet).sort(
      (a, b) => (order.indexOf(a) + 1 || 99) - (order.indexOf(b) + 1 || 99)
    );
    // Real sports per gender only — never fabricate a sport with no matches.
    const sports = {};
    for (const gender of genders) {
      sports[gender] = Array.from(byGender[gender] || []).sort((a, b) => {
        if (a === 'Futebol' && b !== 'Futebol') return -1;
        if (a !== 'Futebol' && b === 'Futebol') return 1;
        return a.localeCompare(b);
      });
    }
    return { availableGenders: genders, sportsByGender: sports };
  }, [data, timeTrigger, account.preferences]);

  const sportsForActiveGender = sportsByGender[activeTab.gender] || [];

  // Keep the active sport + gender valid as data changes.
  useEffect(() => {
    if (availableGenders.length === 0) return;
    let { sport, gender } = activeTab;
    if (!availableGenders.includes(gender)) gender = availableGenders[0];
    const sports = sportsByGender[gender] || [];
    if (sports.length === 0) {
      sport = '';
    } else if (!sports.includes(sport)) {
      sport = sports[0];
    }
    if (sport !== activeTab.sport || gender !== activeTab.gender) {
      setActiveTab({ sport, gender });
    }
  }, [availableGenders, sportsByGender, activeTab]);

  // Matches for the active sport/gender (excluding finished matches)
  const sportMatches = useMemo(() => {
    if (!data?.groups) return [];
    const arr = [];
    for (const g of data.groups) {
      for (const m of g.matches) {
        if (isVisibleMatch(m, account.preferences) && m.sport === activeTab.sport && m.gender === activeTab.gender) {
          if (getMatchStatus(m.kickoff_time, m.status) !== 'finished') {
            arr.push(m);
          }
        }
      }
    }
    return arr;
  }, [data, activeTab, timeTrigger, account.preferences]);

  const { competitions, competitionCounts, canalAbertoCount } = useMemo(() => {
    const counts = {};
    let canal = 0;
    for (const m of sportMatches) {
      if (m.competition) counts[m.competition] = (counts[m.competition] || 0) + 1;
      if (m.channels.some(isChannelCanalAberto)) canal++;
    }
    return {
      competitions: Object.keys(counts).sort((a, b) => a.localeCompare(b)),
      competitionCounts: counts,
      canalAbertoCount: canal,
    };
  }, [sportMatches]);

  const filteredMatches = useMemo(() => {
    let arr = sportMatches;
    if (activeCompetition === 'CanalAberto') {
      arr = arr.filter((m) => m.channels.some(isChannelCanalAberto));
    } else if (activeCompetition) {
      arr = arr.filter((m) => m.competition === activeCompetition);
    }
    if (searchQuery.trim()) arr = arr.filter((m) => matchMatchesQuery(m, searchQuery, lang));
    return arr;
  }, [sportMatches, activeCompetition, searchQuery, lang]);

  const liveCount = useMemo(
    () => filteredMatches.filter((m) => getMatchStatus(m.kickoff_time, m.status) === 'live').length,
    [filteredMatches]
  );

  const matchGroups = useMemo(() => {
    const live = [];
    const rest = [];
    for (const m of filteredMatches) {
      if (getMatchStatus(m.kickoff_time, m.status) === 'live') live.push(m);
      else rest.push(m);
    }
    const groups = [];
    if (live.length) {
      live.sort((a, b) => new Date(a.kickoff_time) - new Date(b.kickoff_time));
      groups.push({ key: 'live', kind: 'live', matches: live });
    }
    for (const dg of groupByDate(rest, timezone)) {
      groups.push({ key: `date-${dg.date}`, kind: 'date', date: dg.date, matches: dg.matches });
    }
    return groups;
  }, [filteredMatches, timezone]);

  const availableDates = useMemo(() => {
    const dates = new Set();
    const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: timezone });
    dates.add(todayStr);

    for (const m of filteredMatches) {
      const d = new Date(m.kickoff_time).toLocaleDateString('en-CA', { timeZone: timezone });
      dates.add(d);
    }
    return Array.from(dates).sort((a, b) => a.localeCompare(b));
  }, [filteredMatches, timezone]);

  useEffect(() => {
    if (availableDates.length > 0) {
      const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: timezone });
      if (!selectedDate || !availableDates.includes(selectedDate)) {
        if (availableDates.includes(todayStr)) {
          setSelectedDate(todayStr);
        } else {
          setSelectedDate(availableDates[0]);
        }
      }
    } else {
      setSelectedDate(null);
    }
  }, [availableDates, selectedDate, timezone]);

  const gameCounts = useMemo(() => {
    const counts = {};
    for (const m of filteredMatches) {
      const d = new Date(m.kickoff_time).toLocaleDateString('en-CA', { timeZone: timezone });
      counts[d] = (counts[d] || 0) + 1;
    }
    return counts;
  }, [filteredMatches, timezone]);

  const displayedGroups = useMemo(() => {
    if (searchQuery.trim() || activeCompetition) {
      return matchGroups;
    }
    if (!selectedDate) return [];
    
    return matchGroups.filter(g => {
      if (g.kind === 'live') {
        return g.matches.some(m => {
          const d = new Date(m.kickoff_time).toLocaleDateString('en-CA', { timeZone: timezone });
          return d === selectedDate;
        });
      }
      return g.date === selectedDate;
    });
  }, [matchGroups, selectedDate, searchQuery, activeCompetition, timezone]);

  const favTotal = useMemo(() => {
    if (!data?.groups) return 0;
    let c = 0;
    for (const g of data.groups) {
      for (const m of g.matches) {
        if (isVisibleMatch(m, account.preferences) && (account.user ? isFavoriteMatch(m, account.preferences.favoriteTeams) : starred.includes(m.id))) {
          if (getMatchStatus(m.kickoff_time, m.status) !== 'finished') {
            c++;
          }
        }
      }
    }
    return c;
  }, [data, starred, timeTrigger, account.user, account.preferences]);

  const favouriteGroups = useMemo(() => {
    if (!data?.groups) return [];
    let arr = [];
    for (const g of data.groups) {
      for (const m of g.matches) {
        if (isVisibleMatch(m, account.preferences) && (account.user ? isFavoriteMatch(m, account.preferences.favoriteTeams) : starred.includes(m.id))) {
          if (getMatchStatus(m.kickoff_time, m.status) !== 'finished') {
            arr.push(m);
          }
        }
      }
    }
    if (searchQuery.trim()) arr = arr.filter((m) => matchMatchesQuery(m, searchQuery, lang));
    return groupByDate(arr, timezone).map((dg) => ({
      key: `fav-${dg.date}`,
      kind: 'date',
      date: dg.date,
      matches: dg.matches,
    }));
  }, [data, starred, searchQuery, lang, timezone, timeTrigger, account.user, account.preferences]);

  const handleSelectSport = useCallback((sport) => {
    setActiveTab((prev) => ({ sport, gender: prev.gender }));
    setActiveCompetition(null);
    setView('matches');
  }, []);

  const handleSelectGender = useCallback(
    (gender) => {
      setActiveTab((prev) => {
        const sports = sportsByGender[gender] || [];
        const sport = sports.includes(prev.sport) ? prev.sport : sports[0] || 'Futebol';
        return { sport, gender };
      });
      setActiveCompetition(null);
    },
    [sportsByGender]
  );

  const viewTitle =
    view === 'favourites'
      ? lang === 'pt'
        ? 'Favoritos'
        : 'Favourites'
      : view === 'newspapers'
      ? lang === 'pt'
        ? 'Jornais'
        : 'Newspapers'
      : view === 'news'
      ? lang === 'pt'
        ? 'Notícias'
        : 'News'
      : sportLabel(activeTab.sport, lang);

  const showMatches = view === 'matches';

  let content;
  if (view === 'newspapers') {
    content = (
      <NewspapersView
        lang={lang}
        timezone={timezone}
        activeNewspaper={activeNewspaper}
        onChangeNewspaper={setActiveNewspaper}
        activeCountry={activeNewspaperCountry}
        onSelectCountry={setActiveNewspaperCountry}
        activeCategory={activeNewspaperCategory}
        onSelectCategory={setActiveNewspaperCategory}
        onAvailableNewspapersChange={setAvailableNewspapers}
        onAvailableCountriesChange={setAvailableNewspaperCountries}
      />
    );
  } else if (view === 'news') {
    content = (
      <NewsView
        personalized={!!account.user}
        favoriteTeams={account.preferences.favoriteTeams}
        lang={lang}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        activeSource={activeNewsSource}
        onAvailableSourcesChange={setAvailableNewsSources}
      />
    );
  } else if (error && !data) {
    content = (
      <EmptyState
        icon="⚠️"
        title={lang === 'pt' ? 'Erro ao carregar jogos' : 'Error loading matches'}
        text={error}
        action={{ label: lang === 'pt' ? 'Tentar novamente' : 'Try again', onClick: refetch }}
      />
    );
  } else if (loading && !data) {
    content = <Skeleton />;
  } else if (showMatches) {
    if (displayedGroups.length > 0) {
      content = (
        <MatchList
          groups={displayedGroups}
          timezone={timezone}
          lang={lang}
          starred={displayStarred}
          onToggleStar={toggleStar}
          hideDateHeaders={!searchQuery.trim() && !activeCompetition}
        />
      );
    } else {
      const noGenderMatches = sportsForActiveGender.length === 0;
      const g =
        activeTab.gender === 'Feminino'
          ? lang === 'pt'
            ? 'femininos'
            : "women's"
          : lang === 'pt'
          ? 'masculinos'
          : "men's";
      let emptyText;
      if (noGenderMatches) {
        emptyText =
          lang === 'pt'
            ? 'Não há jogos deste género de momento.'
            : 'There are none in this category right now.';
      } else if (activeCompetition || searchQuery) {
        emptyText =
          lang === 'pt'
            ? 'Experimenta remover os filtros para ver todos os jogos.'
            : 'Try removing the filters to see every match.';
      } else {
        emptyText =
          lang === 'pt'
            ? 'Aguarda pela próxima atualização automática.'
            : 'Wait for the next automatic update.';
      }
      content = (
        <EmptyState
          title={
            noGenderMatches
              ? lang === 'pt'
                ? `Sem jogos ${g}`
                : `No ${g} matches`
              : lang === 'pt'
              ? 'Sem jogos agendados'
              : 'No matches scheduled'
          }
          text={emptyText}
        />
      );
    }
  } else {
    content =
      favouriteGroups.length > 0 ? (
        <MatchList
          groups={favouriteGroups}
          timezone={timezone}
          lang={lang}
          starred={displayStarred}
          onToggleStar={toggleStar}
        />
      ) : (
        <EmptyState
          icon="★"
          title={lang === 'pt' ? 'Ainda sem favoritos' : 'No favourites yet'}
          text={
            lang === 'pt'
              ? account.user ? 'Escolhe equipas em Personalizar. Os seus jogos visíveis aparecerão aqui.' : 'Toca na estrela de um jogo para o guardares aqui.'
              : 'Tap the star on a match to save it here.'
          }
        />
      );
  }

  return (
    <div className="mf-app">
      <a className="mf-skip" href="#mf-main">
        {lang === 'pt' ? 'Saltar para os jogos' : 'Skip to matches'}
      </a>

      <Sidebar
        lang={lang}
        onOpenLang={() => setLangModalOpen(true)}
        onOpenSearch={() => setSearchOpen(true)}
        searchQuery={searchQuery}
        onSearchChange={setSearchQuery}
        view={view}
        onView={setView}
        activeNewspaper={activeNewspaper}
        onSelectNewspaper={setActiveNewspaper}
        activeNewspaperCountry={activeNewspaperCountry}
        onSelectNewspaperCountry={setActiveNewspaperCountry}
        activeNewspaperCategory={activeNewspaperCategory}
        onSelectNewspaperCategory={setActiveNewspaperCategory}
        availableNewspapers={availableNewspapers}
        availableNewspaperCountries={availableNewspaperCountries}
        activeNewsSource={activeNewsSource}
        onSelectNewsSource={setActiveNewsSource}
        availableNewsSources={availableNewsSources}
        favTotal={favTotal}
        liveCount={liveCount}
        availableGenders={availableGenders}
        activeGender={activeTab.gender}
        onSelectGender={handleSelectGender}
        sports={sportsForActiveGender}
        activeSport={activeTab.sport}
        onSelectSport={handleSelectSport}
        isDev={isDev}
        onRefresh={handleRefresh}
        refreshing={refreshing}
        // Subcategories (competitions) props
        activeCompetition={activeCompetition}
        onSelectCompetition={setActiveCompetition}
        competitions={competitions}
        competitionCounts={competitionCounts}
        canalAbertoCount={canalAbertoCount}
        sportMatchesCount={sportMatches.length}
      />

      <div className="mf-shell">
        <header className="mf-header">
          <AppBar
            lang={lang}
            onOpenLang={() => setLangModalOpen(true)}
            onOpenSearch={() => setSearchOpen(true)}
            searchQuery={searchQuery}
            isDev={isDev}
            onRefresh={handleRefresh}
            refreshing={refreshing}
          />
          {showMatches && (
            <div className="mf-sportpick-row">
              <button
                type="button"
                className="mf-sportpick"
                onClick={() => setSportSheetOpen(true)}
                aria-haspopup="dialog"
                aria-label={lang === 'pt' ? 'Escolher desporto' : 'Choose sport'}
              >
                <span className="mf-sportpick__icon" aria-hidden="true">
                  {SPORT_ICONS[activeTab.sport] || '🏆'}
                </span>
                <span className="mf-sportpick__label">
                  {activeTab.sport
                    ? `${sportLabel(activeTab.sport, lang)} · ${genderLabel(activeTab.gender, lang)}`
                    : genderLabel(activeTab.gender, lang)}
                </span>
                <span className="mf-sportpick__chev" aria-hidden="true">▾</span>
              </button>
            </div>
          )}
        </header>

        <main className="mf-main" id="mf-main" tabIndex={-1}>
          <AccountPanel account={account} matches={allMatches} open={accountOpen} setOpen={setAccountOpen} />
          {data?.last_update && Date.now() - Date.parse(data.last_update) > 6 * 3600000 && <p className="news-archive-notice" role="status">{lang === 'pt' ? 'O guia está a mostrar a última atualização disponível: ' : 'Showing the last available guide update: '}{new Date(data.last_update).toLocaleString(lang === 'pt' ? 'pt-PT' : 'en-GB', {timeZone:timezone})}.</p>}
          {showMatches && <MatchOverview matches={sportMatches} lang={lang} timezone={timezone}
            liveCount={liveCount} onExplore={() => document.getElementById('mf-schedule')?.scrollIntoView({ behavior: 'smooth', block: 'start' })} />}
          {!showMatches && (
            <div className="mf-page-head">
              <div><p className="mf-eyebrow">MATCH FINDER / {viewTitle.toUpperCase()}</p>
                <h1 className="mf-page-title">{view === 'newspapers' ? (lang === 'pt' ? 'A imprensa, num só lugar.' : 'The daily press.') : view === 'news' ? (lang === 'pt' ? 'Para lá do resultado.' : 'Inside the game.') : (lang === 'pt' ? 'O teu calendário pessoal.' : 'Your matchday, saved.')}</h1>
                <p className="mf-page-intro">{view === 'newspapers' ? (lang === 'pt' ? 'As primeiras páginas do mundo, organizadas por país.' : 'Front pages from around the world, organised by country.') : view === 'news' ? (lang === 'pt' ? 'As histórias que dão vida ao desporto.' : 'The stories behind the sport you love.') : (lang === 'pt' ? 'Os jogos que não vais querer perder.' : 'Keep the matches that matter to you close.')}</p>
              </div>
              <span className="mf-page-tz">
                {lang === 'pt' ? 'Fuso' : 'TZ'}: {timezone.replace(/_/g, ' ')}
              </span>
            </div>
          )}

          {showMatches && <div className="mf-schedule-heading" id="mf-schedule">
            <div><p className="mf-eyebrow">{lang === 'pt' ? 'ESCOLHE O TEU PRÓXIMO JOGO' : 'MAKE TIME FOR THE GAME'}</p><h2>{lang === 'pt' ? 'Calendário de jogos' : 'Match schedule'}</h2></div>
            <button type="button" className="mf-schedule-filter" onClick={() => setFilterSheetOpen(true)}><Icon name="filter" size={17} />{lang === 'pt' ? 'Filtros' : 'Filters'}{activeCompetition && <span className="mf-filter-active-dot" />}</button>
          </div>}

          {showMatches && <div className="mf-sport-rail" aria-label={lang === 'pt' ? 'Desportos' : 'Sports'}>
            {sportsForActiveGender.map(sport => <button key={sport} type="button" className={sport === activeTab.sport ? 'is-active' : ''}
              onClick={() => handleSelectSport(sport)} aria-pressed={sport === activeTab.sport}><span aria-hidden="true">{SPORT_ICONS[sport]}</span>{sportLabel(sport, lang)}</button>)}
          </div>}

          {showMatches && availableDates.length > 0 && !searchQuery.trim() && !activeCompetition && (
            <DateNavigator
              dates={availableDates}
              selectedDate={selectedDate}
              onSelectDate={setSelectedDate}
              lang={lang}
              timezone={timezone}
              gameCounts={gameCounts}
            />
          )}

          {content}

          <footer className="mf-footer">
            <span>MATCH FINDER <span className="mf-footer__dot">/</span> {lang === 'pt' ? 'O desporto aproxima-nos.' : 'Made for the love of the game.'}</span>
            <span className="mf-footer__tz">
              {lang === 'pt' ? 'Fuso Horário' : 'Timezone'}: {timezone.replace(/_/g, ' ')}
            </span>
          </footer>
        </main>
      </div>

      <BottomNav
        view={view}
        onView={setView}
        onOpenFilters={() => setFilterSheetOpen(true)}
        onSearch={() => setSearchOpen((o) => !o)}
        searchActive={searchOpen || !!searchQuery}
        favCount={favTotal}
        liveCount={liveCount}
        hasActiveFilter={!!activeCompetition}
        lang={lang}
      />

      <FilterSheet
        isOpen={filterSheetOpen}
        onClose={() => setFilterSheetOpen(false)}
        active={activeCompetition}
        onSelect={setActiveCompetition}
        total={sportMatches.length}
        canalAbertoCount={canalAbertoCount}
        competitions={competitions}
        counts={competitionCounts}
        lang={lang}
      />

      <SportSheet
        isOpen={sportSheetOpen}
        onClose={() => setSportSheetOpen(false)}
        sports={sportsForActiveGender}
        activeSport={activeTab.sport}
        onSelectSport={handleSelectSport}
        genders={availableGenders}
        activeGender={activeTab.gender}
        onSelectGender={handleSelectGender}
        lang={lang}
      />

      <MobileSearch
        open={searchOpen}
        value={searchQuery}
        onChange={setSearchQuery}
        onClose={() => setSearchOpen(false)}
        lang={lang}
      />

      <LanguageModal
        isOpen={langModalOpen}
        onClose={() => setLangModalOpen(false)}
        lang={lang}
        onSelectLang={(newLang) => {
          setLang(newLang);
          langManuallySet.current = true;
        }}
      />

      {toast && (
        <div className="mf-toast" role="alert">
          <span className="mf-toast__icon" aria-hidden="true">ℹ️</span>
          <span className="mf-toast__message">{toast}</span>
          <button
            type="button"
            className="mf-toast__close"
            onClick={() => setToast(null)}
            aria-label={lang === 'pt' ? 'Fechar aviso' : 'Close notification'}
          >
            ×
          </button>
        </div>
      )}
    </div>
  );
}
