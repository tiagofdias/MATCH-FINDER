/** One game: time, teams and channel. Touching it opens the details. */
import { memo, useState } from 'react';
import ChannelPill from './ChannelPill';
import MatchSheet from './MatchSheet';
import { translateCompetition, translateTeam, sportLabel } from '../utils/translate';
import { isChannelCanalAberto } from '../utils/channels';
import { getMatchStatus, isBroadcastTime } from '../utils/matchUtils';
import { followsInMatch } from '../utils/preferences';
import { shortCompetition } from '../utils/sports';

function MatchRow({ match, timezone, lang = 'pt', preferences, onToggleTeam, showSport = false }) {
  const pt = lang === 'pt';
  const [open, setOpen] = useState(false);
  const time = new Date(match.kickoff_time).toLocaleTimeString(pt ? 'pt-PT' : 'en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false });
  const live = getMatchStatus(match.kickoff_time, match.status) === 'live';
  const tvStart = isBroadcastTime(match);
  const home = translateTeam(match.home_team, lang);
  const away = translateTeam(match.away_team, lang);
  const squad = match.squad ? (pt ? match.squad : match.squad.replace(/^Sub-/, 'U')) : null;
  const competition = match.competition ? shortCompetition(translateCompetition(match.competition, lang)) : (pt ? 'Jogo particular' : 'Friendly');
  const channels = [...match.channels].sort((a, b) => Number(isChannelCanalAberto(b, match)) - Number(isChannelCanalAberto(a, match)));
  const mine = name => followsInMatch(name, match, preferences);

  return (
    <li className={`game ${live ? 'game--live' : ''}`}>
      <button type="button" className="game__main" aria-haspopup="dialog" onClick={() => setOpen(true)}
        aria-label={`${time}${tvStart ? (pt ? ', início da transmissão' : ', broadcast start') : ''}, ${home} ${pt ? 'contra' : 'versus'} ${away}, ${competition}, ${channels.map(ch => ch + (isChannelCanalAberto(ch, match) ? (pt ? ' (grátis)' : ' (free)') : '')).join(', ')}. ${pt ? 'Ver detalhes' : 'View details'}`}>
        <span className="game__time">{time}{live && <small>{pt ? 'Direto' : 'Live'}</small>}
          {tvStart && <small className="game__tv">{pt ? 'Início na\u00a0TV' : 'TV start'}</small>}</span>
        <span className="game__body">
          <span className={`game__team ${mine(match.home_team) ? 'is-mine' : ''}`}>{home}</span>
          <span className={`game__team ${mine(match.away_team) ? 'is-mine' : ''}`}>{away}</span>
          <span className="game__meta">{showSport && <b>{sportLabel(match.sport, lang)}</b>}<span>{competition}</span>
            {squad && <span className="tag">{squad}</span>}
            {match.gender === 'Feminino' && <span className="tag">{pt ? 'Feminino' : 'Women'}</span>}</span>
        </span>
      </button>
      <div className="game__channels">
        {channels.map(ch => <ChannelPill key={ch} channel={ch} lang={lang}
          streamUrl={match.broadcast_urls?.[ch] || match.stream_url} exactStreamUrl={match.broadcast_urls?.[ch]} offer={match.free_channels?.[ch]} />)}
      </div>
      {open && <MatchSheet match={match} channels={channels} open onClose={() => setOpen(false)} lang={lang} timezone={timezone}
        preferences={preferences} onToggleTeam={onToggleTeam} />}
    </li>
  );
}

export default memo(MatchRow);
