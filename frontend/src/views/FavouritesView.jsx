import { useMemo, useState } from 'react';
import MatchCard from '../components/MatchCard';
import NewsCard from '../components/NewsCard';
import ArticleReader from '../components/ArticleReader';
import TeamPicker from '../components/TeamPicker';
import Icon from '../components/Icon';
import { articleMatchesTeams, isFollowedMatch } from '../utils/preferences';
import { dayKey, dayLabel } from '../utils/sports';

export default function FavouritesView({ matches, news, lang, timezone, account, onToggleStar, onOpenAccount }) {
  const pt = lang === 'pt';
  const { preferences, user } = account;
  const [picking, setPicking] = useState(false);
  const [open, setOpen] = useState(null);
  const teams = [...preferences.favoriteTeams, ...preferences.favoriteNations];

  const games = useMemo(() => matches.filter(m => isFollowedMatch(m, preferences)), [matches, preferences]);
  const byDay = useMemo(() => {
    const groups = new Map();
    for (const m of games) { const k = dayKey(m.kickoff_time, timezone); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); }
    return [...groups.entries()];
  }, [games, timezone]);
  const stories = useMemo(() => (teams.length ? news.articles.filter(a => articleMatchesTeams(a, teams)).slice(0, 6) : []),
    [news.articles, teams.join('|')]); // eslint-disable-line react-hooks/exhaustive-deps

  const chip = (key, name) => <span key={`${key}:${name}`} className="chip">{name}
    <button type="button" aria-label={pt ? `Deixar de seguir ${name}` : `Unfollow ${name}`} onClick={() => account.toggle(key, name)}><Icon name="close" size={18} /></button></span>;

  return (
    <>
      <h1 className="page-title">{pt ? 'As minhas equipas' : 'My teams'}</h1>
      <p className="page-intro">{pt ? 'Escolha as equipas e seleções que segue. Os jogos e as notícias delas aparecem aqui.' : 'Choose the clubs and national teams you follow. Their games and news appear here.'}</p>

      <div className="panel">
        {teams.length > 0 && <div className="chips">
          {preferences.favoriteTeams.map(n => chip('favoriteTeams', n))}
          {preferences.favoriteNations.map(n => chip('favoriteNations', n))}
        </div>}
        <button type="button" className="btn btn--primary" style={{ justifySelf: 'start' }} onClick={() => setPicking(true)}>
          <Icon name="plus" />{pt ? 'Adicionar equipa ou seleção' : 'Add a club or national team'}</button>
        {account.available && !user && <p className="muted">{pt ? 'As escolhas ficam neste aparelho. ' : 'Your choices stay on this device. '}
          <button type="button" className="btn btn--small" onClick={onOpenAccount}><Icon name="user" size={18} />{pt ? 'Entrar para as ter em todos os aparelhos' : 'Sign in to have them on all devices'}</button></p>}
      </div>

      <section className="section" aria-labelledby="fav-games">
        <h2 className="section__title" id="fav-games"><Icon name="star" />{pt ? 'Próximos jogos' : 'Upcoming games'}</h2>
        {byDay.length === 0 && <div className="empty"><span className="empty__icon" aria-hidden="true">⭐</span>
          <p><strong>{teams.length ? (pt ? 'As suas equipas não têm jogos na televisão nos próximos dias.' : 'Your teams have no TV games in the coming days.') : (pt ? 'Ainda não segue nenhuma equipa nem jogo.' : 'You are not following any team or game yet.')}</strong></p>
          <p className="muted">{pt ? 'Adicione equipas acima, ou toque em "Seguir este jogo" na página Jogos.' : 'Add teams above, or tap "Follow this game" on the Games page.'}</p></div>}
        {byDay.map(([key, list]) => <div key={key}>
          <h3 className="day-heading">{dayLabel(key, lang, timezone)}</h3>
          <div className="match-list">{list.map(m => <MatchCard key={m.id} match={m} lang={lang} timezone={timezone}
            followed starred={preferences.starredMatches.includes(m.id)} onToggleStar={onToggleStar} />)}</div>
        </div>)}
      </section>

      {stories.length > 0 && <section className="section" aria-labelledby="fav-news">
        <h2 className="section__title" id="fav-news"><Icon name="news" />{pt ? 'Notícias das suas equipas' : 'News about your teams'}</h2>
        <div className="news-list">{stories.map(a => <NewsCard key={a.id} article={a} lang={lang} onOpen={setOpen} />)}</div>
      </section>}

      <TeamPicker open={picking} onClose={() => setPicking(false)} matches={matches} preferences={preferences} onToggle={account.toggle} lang={lang} />
      {open && <ArticleReader article={open} lang={lang} onClose={() => setOpen(null)} />}
    </>
  );
}
