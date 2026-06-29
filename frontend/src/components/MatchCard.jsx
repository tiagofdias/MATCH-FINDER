/**
 * MatchCard — Chronological horizontal match row component.
 * Displays Time, Teams/Competition, and Channel Badges in a sleek row.
 * Computes match status dynamically (live/finished) on the client side using current clock time.
 */
import { memo, useMemo } from 'react';
import ChannelBadge from './ChannelBadge';
import StatusBadge from './StatusBadge';
import { translateTeam, translateCompetition } from '../utils/translate';

function MatchCard({ match, timezone, lang = 'pt' }) {
  const kickoff = new Date(match.kickoff_time);
  
  // Format kickoff time string
  const timeStr = useMemo(() => {
    return kickoff.toLocaleTimeString('pt-PT', {
      timeZone: timezone,
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
  }, [kickoff, timezone]);

  // Compute live match state on the client side based on current local clock time
  const currentStatus = useMemo(() => {
    const now = new Date();
    const durationMs = 2 * 60 * 60 * 1000; // 2 hours estimated game length
    const endTime = new Date(kickoff.getTime() + durationMs);

    if (now >= kickoff && now < endTime) {
      return 'live';
    } else if (now >= endTime) {
      return 'finished';
    }
    return match.status; // Fallback to scraper database status
  }, [kickoff, match.status]);

  const isLive = currentStatus === 'live';

  return (
    <article 
      className={`match-row ${isLive ? 'match-row--live' : ''}`} 
      id={`match-${match.id}`}
    >
      {/* Column 1: Time Block */}
      <div className="match-row__time">
        <span className="match-row__kickoff">{timeStr}</span>
        {isLive && <StatusBadge status="live" lang={lang} />}
      </div>

      {/* Column 2: Matchup Details */}
      <div className="match-row__matchup">
        <div className="match-row__teams">
          <span>{translateTeam(match.home_team, lang)}</span>
          <span className="match-row__vs">vs</span>
          <span>{translateTeam(match.away_team, lang)}</span>
        </div>
        <span className="match-row__competition" title={match.competition}>
          {match.competition 
            ? translateCompetition(match.competition, lang) 
            : (lang === 'pt' ? 'Jogo Particular' : 'Friendly Match')}
        </span>
      </div>

      {/* Column 3: Channel Badges */}
      <div className="match-row__channels">
        {match.channels.map((ch) => (
          <ChannelBadge key={ch} channel={ch} streamUrl={match.stream_url} />
        ))}
      </div>
    </article>
  );
}

export default memo(MatchCard);
