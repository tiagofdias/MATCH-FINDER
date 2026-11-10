import { useEffect, useMemo, useState } from 'react';
import MatchRow from '../components/MatchRow';
import MatchFilters from '../components/MatchFilters';
import { filterMatches } from '../utils/matchFilters';
import NewsCard from '../components/NewsCard';
import ArticleReader from '../components/ArticleReader';
import TeamPicker from '../components/TeamPicker';
import Icon from '../components/Icon';
import { articleMatchesTeams, isFollowedMatch } from '../utils/preferences';
import { dayKey, dayLabel, orderSports } from '../utils/sports';

export default function FavouritesView({ matches, news, lang, timezone, preferences, onToggleTeam }) {
  const pt = lang === 'pt';
  const [picking, setPicking] = useState(false);
  const [open, setOpen] = useState(null);
  const [sport, setSport] = useState('Futebol');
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
  const stories = useMemo(() => (teams.length ? news.articles.filter(a => articleMatchesTeams(a, teams) && (sport === 'all' || a.sport === sport)).slice(0, 6) : []),
    [news.articles, teams.join('|'), sport]); // eslint-disable-line react-hooks/exhaustive-deps

  const chip = (key, name) => <span key={`${key}:${name}`} className="team-chip">{name}
    <button type="button" aria-label={pt ? `Deixar de seguir ${name}` : `Unfollow ${name}`} onClick={() => onToggleTeam(key, name)}><Icon name="close" size={13} /></button></span>;

  return (
    <>
      <header className="guide-heading"><h1>{pt ? 'Favoritos' : 'Favourites'}</h1><span>{games.length} {pt ? 'jogos' : 'games'}</span></header>
      <div className="follow-bar">
        {preferences.favoriteTeams.map(n => chip('favoriteTeams', n))}
        {preferences.favoriteNations.map(n => chip('favoriteNations', n))}
        <button type="button" className="btn btn--ink team-add" onClick={() => setPicking(true)}>
          <Icon name="plus" size={15} /><span className="team-add__full">{pt ? 'Seguir equipa ou seleção' : 'Follow a club or national team'}</span><span className="team-add__short">{pt ? 'Equipas' : 'Teams'}</span></button>
      </div>

      <MatchFilters lang={lang} sports={sports} sport={sport} onSport={setSport} competitions={competitions} competition={competition} onCompetition={setCompetition} channelMode={channelMode} onChannelMode={setChannelMode} query={query} onQuery={setQuery} />
      {byDay.length === 0 && <div className="empty">
        <p className="empty__title">{followed.length ? (pt ? 'Nenhum jogo com estes filtros' : 'No games match these filters') : (pt ? 'Ainda não tem jogos favoritos disponíveis' : 'No favourite games available yet')}</p>
        <p className="muted">{pt ? 'Ajuste os filtros ou siga outras equipas.' : 'Adjust the filters or follow more teams.'}</p>
      </div>}
      {byDay.map(([key, list]) => <section className="favourite-day" key={key} aria-label={dayLabel(key, lang, timezone)}>
        <h2 className="section-rule"><span>{dayLabel(key, lang, timezone)}</span><small>{list.length}</small></h2>
        <ul className="stop__list stop__list--flat">{list.map(m => <MatchRow key={m.id} match={m} lang={lang} timezone={timezone} preferences={preferences}
          onToggleTeam={onToggleTeam} showSport={sport === 'all'} />)}</ul>
      </section>)}

      {stories.length > 0 && <section aria-labelledby="fav-news">
        <h2 className="section-rule" id="fav-news">{pt ? 'Notícias das suas equipas' : 'News about your teams'}</h2>
        <div className="news-list">{stories.map(a => <NewsCard key={a.id} article={a} lang={lang} onOpen={setOpen} />)}</div>
      </section>}

      <TeamPicker open={picking} onClose={() => setPicking(false)} matches={matches} preferences={preferences} onToggle={onToggleTeam} lang={lang} />
      {open && <ArticleReader article={open} lang={lang} onClose={() => setOpen(null)} />}
    </>
  );
}
