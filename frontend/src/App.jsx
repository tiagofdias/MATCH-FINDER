/**
 * Match Finder — where to watch the game, plus sports news and front pages.
 * Four sections, always visible and labelled: Jogos, As minhas equipas, Notícias, Jornais.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useMatches } from './hooks/useMatches';
import useAccount from './hooks/useAccount';
import useSettings from './hooks/useSettings';
import useNews from './hooks/useNews';
import { setCompetitionTranslations } from './utils/translate';
import { getMatchStatus } from './utils/matchUtils';
import { isFollowedMatch, isVisibleMatch } from './utils/preferences';
import { requestNotificationPermission, registerNativeNotificationListener, scheduleMatchNotification,
  cancelMatchNotification, syncAllNotifications } from './utils/notifications';
import Icon from './components/Icon';
import SettingsDialog from './components/SettingsDialog';
import AccountDialog from './components/AccountDialog';
import MatchesView from './views/MatchesView';
import FavouritesView from './views/FavouritesView';
import NewsView from './views/NewsView';
import NewspapersView from './views/NewspapersView';

const SECTIONS = [
  { id: 'jogos', icon: 'ball', pt: 'Jogos', en: 'Games' },
  { id: 'favoritos', icon: 'star', pt: 'Minhas equipas', en: 'My teams' },
  { id: 'noticias', icon: 'news', pt: 'Notícias', en: 'News' },
  { id: 'jornais', icon: 'paper', pt: 'Jornais', en: 'Papers' },
];
const sectionFromHash = () => {
  const id = window.location.hash.replace(/^#\/?/, '');
  return SECTIONS.some(s => s.id === id) ? id : 'jogos';
};

function Tabs({ section, onSelect, lang, followedCount, className }) {
  return (
    <nav className={`tabs ${className}`} aria-label={lang === 'pt' ? 'Secções' : 'Sections'}>
      {SECTIONS.map(s => <button key={s.id} type="button" className="tab" aria-current={section === s.id ? 'page' : undefined} onClick={() => onSelect(s.id)}>
        <Icon name={s.icon} size={24} />{lang === 'pt' ? s.pt : s.en}
        {s.id === 'favoritos' && followedCount > 0 && <span className="tab__count" aria-label={lang === 'pt' ? `${followedCount} jogos` : `${followedCount} games`}>{followedCount}</span>}
      </button>)}
    </nav>
  );
}

export default function App() {
  const [settings, updateSettings] = useSettings();
  const lang = settings.lang;
  const pt = lang === 'pt';
  const account = useAccount(lang);
  const news = useNews();
  const { data, loading, error, refetch } = useMatches();
  const [section, setSection] = useState(sectionFromHash);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [accountOpen, setAccountOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [, setTick] = useState(0);
  const timezone = useMemo(() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Lisbon'; } catch { return 'Europe/Lisbon'; } }, []);

  // Sections live in the address (#noticias), so Back and bookmarks work.
  useEffect(() => {
    const onHash = () => setSection(sectionFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const go = useCallback(id => {
    if (id !== section) window.location.hash = `/${id}`;
    window.scrollTo({ top: 0 });
    document.getElementById('main')?.focus({ preventScroll: true });
  }, [section]);

  useEffect(() => { if (account.recovering) setAccountOpen(true); }, [account.recovering]);
  useEffect(() => { if (data?.competition_translations) setCompetitionTranslations(data.competition_translations); }, [data]);
  useEffect(() => { const t = setInterval(() => setTick(n => n + 1), 60000); return () => clearInterval(t); }, []);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(null), 6000); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { registerNativeNotificationListener(); }, []);

  const prefs = account.preferences;
  const matches = useMemo(() => (data?.groups || []).flatMap(g => g.matches)
    .filter(m => isVisibleMatch(m, prefs) && getMatchStatus(m.kickoff_time, m.status) !== 'finished'),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [data, prefs.hiddenSports, prefs.hiddenCompetitions, Math.floor(Date.now() / 60000)]);
  const followedIds = useMemo(() => matches.filter(m => isFollowedMatch(m, prefs)).map(m => m.id), [matches, prefs]);

  // Reminders at kickoff for every followed game (phone notification or browser alert).
  useEffect(() => { if (matches.length) syncAllNotifications(matches, followedIds, lang); }, [matches, followedIds, lang]);

  const toggleStar = useCallback(async match => {
    const following = prefs.starredMatches.includes(match.id);
    account.toggle('starredMatches', match.id);
    if (following) {
      cancelMatchNotification(match.id);
      setToast(pt ? 'Deixou de seguir este jogo.' : 'You stopped following this game.');
      return;
    }
    const allowed = await requestNotificationPermission();
    if (allowed) scheduleMatchNotification(match, lang);
    setToast(pt
      ? `A seguir: ${match.home_team} contra ${match.away_team}. Está em "Minhas equipas".${allowed ? ' Avisamos quando começar.' : ''}`
      : `Following ${match.home_team} vs ${match.away_team}. It is in "My teams".${allowed ? " We'll remind you when it starts." : ''}`);
  }, [account, prefs.starredMatches, lang, pt]);

  let page;
  if (section === 'noticias') page = <NewsView news={news} lang={lang} preferences={prefs} />;
  else if (section === 'jornais') page = <NewspapersView lang={lang} timezone={timezone} />;
  else if (loading && !data) page = <div className="loading" role="status"><span className="spinner" />{pt ? 'A carregar jogos…' : 'Loading games…'}</div>;
  else if (error && !data) page = <div className="empty"><span className="empty__icon" aria-hidden="true">⚠️</span>
    <p><strong>{pt ? 'Não foi possível carregar os jogos.' : 'Could not load the games.'}</strong></p>
    <p className="muted">{pt ? 'Verifique a ligação à internet.' : 'Check your internet connection.'}</p>
    <button type="button" className="btn btn--primary" onClick={refetch}>{pt ? 'Tentar outra vez' : 'Try again'}</button></div>;
  else if (section === 'favoritos') page = <FavouritesView matches={matches} news={news} lang={lang} timezone={timezone}
    account={account} onToggleStar={toggleStar} onOpenAccount={() => setAccountOpen(true)} />;
  else page = <MatchesView matches={matches} lang={lang} timezone={timezone} preferences={prefs} onToggleStar={toggleStar} lastUpdate={data?.last_update} />;

  const accountLabel = account.user ? (pt ? 'A minha conta' : 'My account') : (pt ? 'Entrar' : 'Sign in');
  return (
    <div className="app">
      <a className="skip" href="#main" onClick={e => { e.preventDefault(); document.getElementById('main')?.focus(); }}>
        {pt ? 'Saltar para o conteúdo' : 'Skip to content'}</a>
      <header className="topbar">
        <div className="topbar__inner">
          <button type="button" className="brand" onClick={() => go('jogos')} aria-label={pt ? 'Match Finder, ir para Jogos' : 'Match Finder, go to Games'}>
            <span className="brand__logo"><Icon name="ball" size={26} /></span>
            <span><span className="brand__name">Match Finder</span><br /><span className="brand__tag">{pt ? 'Onde dá o jogo' : 'Where to watch the game'}</span></span>
          </button>
          <button type="button" className="btn" onClick={() => setSettingsOpen(true)} aria-label={pt ? 'Definições: texto, cores e língua' : 'Settings: text, colours and language'}>
            <Icon name="settings" /><span className="btn__text">{pt ? 'Definições' : 'Settings'}</span></button>
          <button type="button" className={`btn ${account.user ? '' : 'btn--primary'}`} onClick={() => setAccountOpen(true)} aria-label={accountLabel}>
            <Icon name="user" /><span className="btn__text">{accountLabel}</span></button>
        </div>
        <Tabs section={section} onSelect={go} lang={lang} followedCount={followedIds.length} className="tabs--top" />
      </header>

      <main className="main" id="main" tabIndex={-1}>{page}</main>

      <footer className="footer">
        <p>{pt ? 'Horários na hora de ' : 'Times shown for '}{timezone.replace(/_/g, ' ')}. {pt ? 'Grátis e sem publicidade.' : 'Free and ad-free.'}</p>
      </footer>

      <Tabs section={section} onSelect={go} lang={lang} followedCount={followedIds.length} className="tabs--bottom" />

      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} settings={settings} onChange={updateSettings} />
      <AccountDialog open={accountOpen} onClose={() => setAccountOpen(false)} account={account} lang={lang} />

      {toast && <div className="toast" role="status">
        <p>{toast}</p>
        <button type="button" onClick={() => setToast(null)}>{pt ? 'OK' : 'OK'}</button>
      </div>}
    </div>
  );
}
