/**
 * One fixture: time · competition · teams · channels. Secondary actions (follow a team,
 * calendar, sources) appear only when the line is opened.
 */
import { memo, useState } from 'react';
import ChannelPill from './ChannelPill';
import Icon from './Icon';
import { translateCompetition, translateTeam, sportLabel } from '../utils/translate';
import { isChannelCanalAberto } from '../utils/channels';
import { getGoogleCalendarLink, getMatchStatus, isBroadcastTime } from '../utils/matchUtils';
import { isNationTeam } from '../utils/nations';
import { sportColor, shortCompetition, competitionColor } from '../utils/sports';

function startsIn(kickoff, pt) {
  const mins = Math.round((Date.parse(kickoff) - Date.now()) / 60000);
  if (mins <= 0) return null;
  if (mins < 60) return pt ? `começa daqui a ${mins} min` : `starts in ${mins} min`;
  const h = Math.round(mins / 60);
  if (h < 24) return pt ? `começa daqui a ${h} h` : `starts in ${h} h`;
  const d = Math.round(h / 24);
  return pt ? `daqui a ${d} ${d === 1 ? 'dia' : 'dias'}` : `in ${d} ${d === 1 ? 'day' : 'days'}`;
}

function MatchRow({ match, timezone, lang = 'pt', preferences, onToggleTeam, showSport = false, showDay = false }) {
  const pt = lang === 'pt';
  const [open, setOpen] = useState(false);
  const kickoff = new Date(match.kickoff_time);
  const locale = pt ? 'pt-PT' : 'en-GB';
  const time = kickoff.toLocaleTimeString(locale, { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false });
  const status = getMatchStatus(match.kickoff_time, match.status);
  const live = status === 'live';
  const home = translateTeam(match.home_team, lang);
  const away = translateTeam(match.away_team, lang);
  const squad = match.squad ? (pt ? match.squad : match.squad.replace(/^Sub-/, 'U')) : null;
  const competition = match.competition ? shortCompetition(translateCompetition(match.competition, lang)) : (pt ? 'Jogo particular' : 'Friendly');
  const channels = [...match.channels].sort((a, b) => Number(isChannelCanalAberto(b)) - Number(isChannelCanalAberto(a)));
  const sources = [...new Map((match.broadcast_evidence || [])
    .filter(e => e.status === 'accepted' && /^https?:\/\//i.test(e.source_url || ''))
    .map(e => [`${e.channel}|${e.source}`, e])).values()];
  const teamKey = name => (isNationTeam(name) ? 'favoriteNations' : 'favoriteTeams');
  const followsTeam = name => preferences[teamKey(name)].includes(name);

  return (
    <li className={`fx fx--no-save ${live ? 'fx--live' : ''} ${open ? 'is-open' : ''}`} style={{ '--sport': sportColor(match.sport), '--competition': competitionColor(match.competition) }}>
      <button type="button" className="fx__main" aria-expanded={open} onClick={() => setOpen(o => !o)}
        aria-label={`${time}, ${home} ${pt ? 'contra' : 'versus'} ${away}, ${competition}. ${pt ? 'Mais opções' : 'More options'}`}>
        <span className="fx__time">
          {time}
          {showDay && <small>{kickoff.toLocaleDateString(locale, { timeZone: timezone, weekday: 'short', day: 'numeric' }).replace('.', '')}</small>}
          {!live && isBroadcastTime(match) && <small>{pt ? 'início TV' : 'TV start'}</small>}
          {live && <small className="fx__live">{pt ? 'Direto' : 'Live'}</small>}
        </span>
        <span className="fx__body">
          <span className="fx__meta">{showSport && <span className="fx__sport"><i className="fx__dot" aria-hidden="true" />{sportLabel(match.sport, lang)}</span>}<span className="fx__competition">{competition}</span></span>
          <span className="fx__teams">
            <span className={followsTeam(match.home_team) ? 'is-mine' : ''}>{home}</span>
            <span className="fx__v" aria-hidden="true">v</span>
            <span className={followsTeam(match.away_team) ? 'is-mine' : ''}>{away}</span>
            {squad && <span className="fx__tag">{squad}</span>}
            {match.gender === 'Feminino' && <span className="fx__tag">{pt ? 'Feminino' : 'Women'}</span>}
          </span>
        </span>
      </button>
      <div className="fx__channels">
        {channels.map(ch => <ChannelPill key={ch} channel={ch} lang={lang}
          streamUrl={match.broadcast_urls?.[ch] || match.stream_url} exactStreamUrl={match.broadcast_urls?.[ch]} />)}
      </div>
      {open && <div className="fx__more">
        <p className="fx__note">
          {live ? (pt ? 'A decorrer agora' : 'In progress') : startsIn(match.kickoff_time, pt)}
          {' · '}{kickoff.toLocaleDateString(locale, { timeZone: timezone, weekday: 'long', day: 'numeric', month: 'long' })}
          {isBroadcastTime(match) && (pt ? ' · Hora de início da transmissão; o jogo pode começar uns minutos depois.' : ' · Broadcast start time; the match may kick off a few minutes later.')}
        </p>
        <div className="fx__actions">
          {[match.home_team, match.away_team].map(name => {
            const on = followsTeam(name);
            return <button key={name} type="button" className="chip" aria-pressed={on} onClick={() => onToggleTeam(teamKey(name), name)}>
              <Icon name={on ? 'check' : 'plus'} size={14} />{on ? (pt ? `A seguir ${name}` : `Following ${name}`) : (pt ? `Seguir ${name}` : `Follow ${name}`)}</button>;
          })}
          {!live && <a className="chip" href={getGoogleCalendarLink(match)} target="_blank" rel="noopener noreferrer">
            <Icon name="calendar" size={14} />{pt ? 'Calendário' : 'Calendar'}</a>}
        </div>
        {(sources.length > 0 || match.kickoff_source_url) && <p className="fx__sources">{pt ? 'Fontes' : 'Sources'}:{' '}
          {sources.map(e => <a key={`${e.channel}|${e.source}`} href={e.source_url} target="_blank" rel="noopener noreferrer">{e.channel} · {e.source}</a>)}
          {match.kickoff_source_url && <a href={match.kickoff_source_url} target="_blank" rel="noopener noreferrer">{pt ? 'ficha do jogo' : 'fixture page'}</a>}
        </p>}
      </div>}
    </li>
  );
}

export default memo(MatchRow);
