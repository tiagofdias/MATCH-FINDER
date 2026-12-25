import { useEffect, useMemo, useState } from 'react';
import MatchRow from '../components/MatchRow';
import MatchFilters from '../components/MatchFilters';
import { filterMatches } from '../utils/matchFilters';
import NewsCard from '../components/NewsCard';
import ArticleReader from '../components/ArticleReader';
import TeamPicker from '../components/TeamPicker';
import TeamScope, { scopeText } from '../components/TeamScope';
import Dialog from '../components/Dialog';
import Icon from '../components/Icon';
import { isFollowedArticle, isFollowedMatch, scopeOf } from '../utils/preferences';
import { dayKey, dayLabel, orderSports } from '../utils/sports';

export default function FavouritesView({ matches, news, lang, timezone, preferences, onToggleTeam, onScope }) {
  const pt = lang === 'pt';
  const [picking, setPicking] = useState(false);
  const [choosing, setChoosing] = useState(null);
  const [open, setOpen] = useState(null);
  const [sport, setSport] = useState('all');
  const [competition, setCompetition] = useState('');
  const [channelMode, setChannelMode] = useState('all');
  const [query, setQuery] = useState('');
  const teams = [...preferences.favoriteTeams, ...preferences.favoriteNations];

  const followed = useMemo(() => matches.filter(m => isFollowedMatch(m, preferences)), [matches, preferences]);
  const sports = orderSports(followed.reduce((counts, m) => { counts[m.sport] = (counts[m.sport] || 0) + 1; return counts; }, {}));
  // Retain the saved sport even when its next fixture is outside the current schedule.
  if (sport !== 'all' && !sports.includes(sport)) sports.push(sport);
  const competitions = [...new Set(followed.filter(m => sport === 'all' || m.sport === sport).map(m => m.competition).filter(Boolean))].sort().map(name => ({ name }));
  useEffect(() => { if (competition && !competitions.some(c => c.name === competition)) setCompetition(''); }, [competition, competitions.map(c => c.name).join('|')]);
  const games = useMemo(() => filterMatches(followed, { sport, competition, channelMode, query, lang }), [followed, sport, competition, channelMode, query, lang]);
  const byDay = useMemo(() => {
    const groups = new Map();
    for (const m of games) { const k = dayKey(m.kickoff_time, timezone); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); }
    return [...groups.entries()];
  }, [games, timezone]);
  const stories = useMemo(() => (teams.length ? news.articles.filter(a => isFollowedArticle(a, preferences) && (sport === 'all' || a.sport === sport)).slice(0, 6) : []),
    [news.articles, preferences, sport]); // eslint-disable-line react-hooks/exhaustive-deps

  const chip = (key, name) => <span key={`${key}:${name}`} className="team-chip">
    <button type="button" className="team-chip__name" aria-haspopup="dialog" onClick={() => setChoosing(name)}>{name}<small>{scopeText(scopeOf(name, preferences), lang)}</small></button>
    <button type="button" className="team-chip__off" aria-label={pt ? `Deixar de seguir ${name}` : `Unfollow ${name}`} onClick={() => onToggleTeam(key, name)}><Icon name="close" size={13} /></button></span>;

  const title = <header className="heading"><h1>{pt ? 'Favoritos' : 'Favourites'}</h1><p>{games.length} {games.length === 1 ? (pt ? 'jogo' : 'game') : (pt ? 'jogos' : 'games')}</p></header>;

  return (
    <>
      {followed.length === 0 ? title : <MatchFilters title={title} defaultSport="all" lang={lang} sports={sports} sport={sport} onSport={setSport} competitions={competitions} competition={competition} onCompetition={setCompetition} channelMode={channelMode} onChannelMode={setChannelMode} query={query} onQuery={setQuery} />}
      <div className="follow-bar">
        {preferences.favoriteTeams.map(n => chip('favoriteTeams', n))}
        {preferences.favoriteNations.map(n => chip('favoriteNations', n))}
        <button type="button" className="btn btn--primary" onClick={() => setPicking(true)}>
          <Icon name="plus" size={17} />{teams.length ? (pt ? 'Mais equipas' : 'More teams') : (pt ? 'Escolher equipas' : 'Choose teams')}</button>
      </div>

      {byDay.length === 0 && <div className="empty">
        <p className="empty__title">{followed.length ? (pt ? 'Nenhum jogo com estes filtros' : 'No games match these filters') : teams.length ? (pt ? 'As suas equipas não têm jogos na TV nos próximos dias' : 'Your teams have no games on TV in the coming days') : (pt ? 'Ainda não segue nenhuma equipa' : 'You do not follow any team yet')}</p>
        <p className="muted">{followed.length ? (pt ? 'Mude os filtros para ver mais jogos.' : 'Change the filters to see more games.') : (pt ? 'Os jogos das equipas que escolher aparecem aqui, com o canal e a hora.' : 'Games of the teams you choose appear here, with channel and time.')}</p>
      </div>}
      {byDay.map(([key, list]) => <section key={key} aria-label={dayLabel(key, lang, timezone)}>
        <h2 className="subhead">{dayLabel(key, lang, timezone)}</h2>
        <ul className="games">{list.map(m => <MatchRow key={m.id} match={m} lang={lang} timezone={timezone} preferences={preferences}
          onToggleTeam={onToggleTeam} showSport={sport === 'all'} />)}</ul>
      </section>)}

      {stories.length > 0 && <section aria-labelledby="fav-news">
        <h2 className="subhead" id="fav-news">{pt ? 'Notícias das suas equipas' : 'News about your teams'}</h2>
        <div className="news-list">{stories.map(a => <NewsCard key={a.id} article={a} lang={lang} onOpen={setOpen} />)}</div>
      </section>}

      <TeamPicker open={picking} onClose={() => setPicking(false)} matches={matches} preferences={preferences} onToggle={onToggleTeam} onScope={onScope} lang={lang} />
      <Dialog open={choosing !== null} onClose={() => setChoosing(null)} title={choosing} eyebrow={pt ? 'O que quer seguir' : 'What to follow'} closeLabel={pt ? 'Fechar' : 'Close'}>
        {choosing && <TeamScope team={choosing} matches={matches} preferences={preferences} onScope={onScope} lang={lang} />}
        <button type="button" className="btn btn--primary btn--block" onClick={() => setChoosing(null)}>{pt ? 'Pronto' : 'Done'}</button>
      </Dialog>
      {open && <ArticleReader article={open} lang={lang} onClose={() => setOpen(null)} />}
    </>
  );
}
