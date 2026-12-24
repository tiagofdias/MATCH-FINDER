/**
 * Match Finder — what is on, when, and on which channel.
 * Four sections: in the top bar on a computer, in a tab bar at the bottom on a phone.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useMatches } from './hooks/useMatches';
import useDevicePreferences from './hooks/useDevicePreferences';
import useSettings from './hooks/useSettings';
import useNews from './hooks/useNews';
import { setCompetitionTranslations } from './utils/translate';
import { getMatchStatus } from './utils/matchUtils';
import { isFollowedMatch, isVisibleMatch } from './utils/preferences';
import { registerNativeNotificationListener, syncAllNotifications } from './utils/notifications';
import Icon from './components/Icon';
import SettingsDialog from './components/SettingsDialog';
import MatchesView from './views/MatchesView';
import FavouritesView from './views/FavouritesView';
import NewsView from './views/NewsView';
import NewspapersView from './views/NewspapersView';

const SECTIONS = [
  { id: 'jogos', icon: 'tv', pt: 'Jogos', en: 'Games' },
  { id: 'favoritos', icon: 'star', pt: 'Favoritos', en: 'Favourites' },
  { id: 'noticias', icon: 'news', pt: 'Notícias', en: 'News' },
  { id: 'jornais', icon: 'paper', pt: 'Jornais', en: 'Papers' },
];
const sectionFromHash = () => {
  const id = window.location.hash.replace(/^#\/?/, '');
  return SECTIONS.some(s => s.id === id) ? id : 'jogos';
};

/** The centre circle of a pitch, with a play sign for the ball. Also the app icon. */
const Mark = () => <svg className="mark" viewBox="0 0 32 32" aria-hidden="true">
  <path d="M0 16h5.5M26.5 16H32" /><circle cx="16" cy="16" r="10.5" /><path className="mark__play" d="M13 10.8v10.4l8.4-5.2z" /></svg>;

export default function App() {
  const [settings, updateSettings] = useSettings();
  const lang = settings.lang;
  const pt = lang === 'pt';
  const { preferences: prefs, toggle } = useDevicePreferences();
  const news = useNews();
  const { data, loading, error, refetch } = useMatches();
  const [section, setSection] = useState(sectionFromHash);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [toast, setToast] = useState(null);
  const [, setTick] = useState(0);
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  const timezone = useMemo(() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'Europe/Lisbon'; } catch { return 'Europe/Lisbon'; } }, []);

  // Sections live in the address (#/noticias), so Back and bookmarks work.
  useEffect(() => {
    const onHash = () => setSection(sectionFromHash());
    window.addEventListener('hashchange', onHash);
    return () => window.removeEventListener('hashchange', onHash);
  }, []);
  const go = useCallback(id => {
    if (id !== section) window.location.hash = `/${id}`;
    window.scrollTo({ top: 0 });
  }, [section]);

  useEffect(() => { if (data?.competition_translations) setCompetitionTranslations(data.competition_translations); }, [data]);
  useEffect(() => { const t = setInterval(() => setTick(n => n + 1), 60000); return () => clearInterval(t); }, []);
  useEffect(() => { if (!toast) return undefined; const t = setTimeout(() => setToast(null), 5000); return () => clearTimeout(t); }, [toast]);
  useEffect(() => { registerNativeNotificationListener(); }, []);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine !== false);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);

  const matches = useMemo(() => (data?.groups || []).flatMap(g => g.matches)
    .filter(m => isVisibleMatch(m, prefs) && getMatchStatus(m.kickoff_time, m.status) !== 'finished')
    .sort((a, b) => Date.parse(a.kickoff_time) - Date.parse(b.kickoff_time)),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [data, prefs.hiddenSports, prefs.hiddenCompetitions, Math.floor(Date.now() / 60000)]);
  const followedIds = useMemo(() => matches.filter(m => isFollowedMatch(m, prefs)).map(m => m.id), [matches, prefs]);

  // Reminders at kickoff for every followed game (phone notification or browser alert).
  useEffect(() => { if (matches.length) syncAllNotifications(matches, followedIds, lang); }, [matches, followedIds, lang]);

  const toggleTeam = useCallback((key, name) => {
    const on = prefs[key].includes(name);
    toggle(key, name);
    setToast(on ? (pt ? `Deixou de seguir ${name}.` : `Unfollowed ${name}.`) : (pt ? `A seguir ${name}. Os jogos aparecem nos Favoritos.` : `Following ${name}. Games appear in Favourites.`));
  }, [toggle, prefs, pt]);

  let page;
  if (section === 'noticias') page = <NewsView news={news} lang={lang} preferences={prefs} />;
  else if (section === 'jornais') page = <NewspapersView lang={lang} timezone={timezone} />;
  else if (loading && !data) page = <div className="loading" role="status"><span className="spinner" />{pt ? 'A carregar jogos…' : 'Loading games…'}</div>;
  else if (error && !data) page = <div className="empty">
    <p className="empty__title">{pt ? 'Não foi possível carregar os jogos' : 'Could not load the games'}</p>
    <p className="muted">{pt ? 'Verifique a ligação à internet.' : 'Check your internet connection.'}</p>
    <button type="button" className="btn btn--ink" onClick={refetch}>{pt ? 'Tentar outra vez' : 'Try again'}</button></div>;
  else if (section === 'favoritos') page = <FavouritesView matches={matches} news={news} lang={lang} timezone={timezone}
    preferences={prefs} onToggleTeam={toggleTeam} />;
  else page = <MatchesView matches={matches} news={news} lang={lang} timezone={timezone} preferences={prefs}
    onToggleTeam={toggleTeam} lastUpdate={data?.last_update} onGo={go} />;

  const navItem = (s, className) => (
    <button key={s.id} type="button" className={className} aria-current={section === s.id ? 'page' : undefined} onClick={() => go(s.id)}>
      <Icon name={s.icon} size={22} /><span>{pt ? s.pt : s.en}</span>
      {s.id === 'favoritos' && followedIds.length > 0 && <span className="badge">{followedIds.length}</span>}
    </button>);

  return (
    <div className="app">
      <a className="skip" href="#main" onClick={e => { e.preventDefault(); document.getElementById('main')?.focus(); }}>
        {pt ? 'Saltar para o conteúdo' : 'Skip to content'}</a>

      <header className="masthead">
        <div className="masthead__inner">
          <button type="button" className="wordmark" onClick={() => go('jogos')} aria-label="Match Finder">
            <Mark />Match Finder
          </button>
          <nav className="nav" aria-label={pt ? 'Secções' : 'Sections'}>{SECTIONS.map(s => navItem(s, 'nav__link'))}</nav>
          <button type="button" className="icon-btn" onClick={() => setSettingsOpen(true)} aria-label={pt ? 'Definições' : 'Settings'} title={pt ? 'Definições' : 'Settings'}><Icon name="settings" size={22} /></button>
        </div>
      </header>

      <main className="main" id="main" tabIndex={-1}>
        {(!online || data?.savedCopy) && <p className="notice" role="status">{pt ? 'Sem internet. Está a ver a última lista guardada neste aparelho.' : 'You are offline. This is the last list saved on this device.'}</p>}
        {page}
      </main>

      <nav className="tabbar" aria-label={pt ? 'Secções' : 'Sections'}>{SECTIONS.map(s => navItem(s, 'tabbar__link'))}</nav>

      <SettingsDialog open={settingsOpen} onClose={() => setSettingsOpen(false)} settings={settings} onChange={updateSettings} />

      {toast && <div className="toast" role="status"><p>{toast}</p>
        <button type="button" onClick={() => setToast(null)} aria-label={pt ? 'Fechar aviso' : 'Dismiss'}><Icon name="close" size={15} /></button></div>}
    </div>
  );
}
