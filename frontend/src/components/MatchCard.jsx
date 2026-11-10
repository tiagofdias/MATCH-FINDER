/**
 * One game: time, the two teams, the competition and where to watch, in that order.
 * The follow button and calendar link have text labels, not only icons.
 */
import { memo } from 'react';
import ChannelPill from './ChannelPill';
import Icon from './Icon';
import { translateCompetition, translateTeam, sportLabel, genderLabel } from '../utils/translate';
import { isChannelCanalAberto } from '../utils/channels';
import { getGoogleCalendarLink, getMatchStatus } from '../utils/matchUtils';

function countdown(kickoff, pt) {
  const mins = Math.round((Date.parse(kickoff) - Date.now()) / 60000);
  if (mins <= 0 || mins >= 12 * 60) return null;
  if (mins < 60) return pt ? `Começa daqui a ${mins} min` : `Starts in ${mins} min`;
  const h = Math.round(mins / 60);
  return pt ? `Daqui a ${h} ${h === 1 ? 'hora' : 'horas'}` : `In ${h} ${h === 1 ? 'hour' : 'hours'}`;
}

function MatchCard({ match, timezone, lang = 'pt', followed, starred, onToggleStar, showDate = false }) {
  const pt = lang === 'pt';
  const locale = pt ? 'pt-PT' : 'en-GB';
  const kickoff = new Date(match.kickoff_time);
  const time = kickoff.toLocaleTimeString(locale, { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false });
  const date = kickoff.toLocaleDateString(locale, { timeZone: timezone, weekday: 'short', day: 'numeric', month: 'short' });
  const status = getMatchStatus(match.kickoff_time, match.status);
  const live = status === 'live';
  const home = translateTeam(match.home_team, lang);
  const away = translateTeam(match.away_team, lang);
  const squad = match.squad ? (pt ? match.squad : match.squad.replace(/^Sub-/, 'U')) : null;
  const competition = match.competition ? translateCompetition(match.competition, lang) : (pt ? 'Jogo particular' : 'Friendly');
  const category = `${sportLabel(match.sport, lang)} ${genderLabel(match.gender, lang).toLowerCase()}`;
  // Free channels first, so the easiest option to watch is the first one read.
  const channels = [...match.channels].sort((a, b) => Number(isChannelCanalAberto(b)) - Number(isChannelCanalAberto(a)));
  const sources = (match.broadcast_evidence || []).filter(e => e.status === 'accepted' && /^https?:\/\//i.test(e.source_url || ''));
  const uniqueSources = [...new Map(sources.map(e => [`${e.channel}|${e.source_url}`, e])).values()];
  const soon = !live && countdown(match.kickoff_time, pt);

  return (
    <article className={`match ${live ? 'match--live' : ''}`} aria-label={`${time}, ${home} ${pt ? 'contra' : 'versus'} ${away}`}>
      <div className="match__time">
        <span>{time}</span>
        {showDate && <span className="match__when">{date}</span>}
        {live && <span className="live-badge">{pt ? 'Em direto' : 'Live now'}</span>}
        {soon && <span className="match__when">{soon}</span>}
      </div>
      <div>
        <p className="match__teams">
          {home}<span className="match__vs">{pt ? 'contra' : 'vs'}</span>{away}
          {squad && <span className="badge" title={pt ? 'Escalão' : 'Age group'}>{squad}</span>}
        </p>
        <p className="match__comp">{competition} · {category}</p>
        <div className="match__where">
          <span className="match__where-label"><Icon name="tv" size={20} /> {pt ? 'Onde ver:' : 'Watch on:'}</span>
          {channels.map(ch => <ChannelPill key={ch} channel={ch} lang={lang}
            streamUrl={match.broadcast_urls?.[ch] || match.stream_url} exactStreamUrl={match.broadcast_urls?.[ch]} />)}
        </div>
        {status === 'upcoming' && <div className="match__actions">
          <button type="button" className="btn btn--small star-btn" aria-pressed={starred} onClick={() => onToggleStar(match)}>
            <Icon name="star" size={20} />
            {starred ? (pt ? 'A seguir este jogo' : 'Following') : (pt ? 'Seguir este jogo' : 'Follow this game')}
          </button>
          <a className="btn btn--small" href={getGoogleCalendarLink(match)} target="_blank" rel="noopener noreferrer">
            <Icon name="calendar" size={20} />{pt ? 'Pôr no calendário' : 'Add to calendar'}
          </a>
          {followed && !starred && <span className="badge" style={{ alignSelf: 'center' }}>{pt ? 'Da sua equipa' : 'Your team'}</span>}
        </div>}
      </div>
      {uniqueSources.length > 0 && <details className="match__details">
        <summary>{pt ? 'Mais detalhes sobre este jogo' : 'More details about this game'}</summary>
        <ul>
          {uniqueSources.map(e => <li key={`${e.channel}|${e.source_url}`}>
            <a href={e.source_url} target="_blank" rel="noopener noreferrer">{e.channel} — {pt ? 'fonte' : 'source'}: {e.source}</a></li>)}
          {match.kickoff_source_url && <li><a href={match.kickoff_source_url} target="_blank" rel="noopener noreferrer">
            {pt ? 'Ficha oficial do jogo (hora e modalidade)' : 'Official fixture page (time and sport)'}</a></li>}
        </ul>
      </details>}
    </article>
  );
}

export default memo(MatchCard);
