/**
 * MatchCard — Chronological horizontal match row component.
 * Displays Time, Teams/Competition, and Channel Badges in a sleek row.
 * Computes match status dynamically (live/finished) on the client side using current clock time.
 */
import { memo, useMemo } from 'react';
import ChannelBadge from './ChannelBadge';
import StatusBadge from './StatusBadge';
import { translateTeam, translateCompetition } from '../utils/translate';
import { getCountdownText, getGoogleCalendarLink } from '../utils/matchUtils';

function MatchCard({ match, timezone, lang = 'pt', isStarred, onToggleStar }) {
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
  const isUpcoming = currentStatus !== 'finished' && currentStatus !== 'live';

  const countdown = useMemo(() => getCountdownText(match.kickoff_time, lang), [match.kickoff_time, lang]);
  const hasMultipleChannels = match.channels.length > 1;

  return (
    <article 
      className={`match-row ${isLive ? 'match-row--live' : ''} ${
        isStarred ? 'match-row--starred' : ''
      } ${
        hasMultipleChannels ? 'match-row--multiple-channels' : 'match-row--single-channel'
      }`} 
      id={`match-${match.id}`}
    >
      {/* Column 1: Time Block */}
      <div className="match-row__time">
        <span className="match-row__kickoff">{timeStr}</span>
      </div>

      {/* Column 2: Competition */}
      <div className="match-row__competition-col">
        <span className="match-row__competition" title={match.competition}>
          {match.competition 
            ? translateCompetition(match.competition, lang) 
            : (lang === 'pt' ? 'Jogo Particular' : 'Friendly Match')}
        </span>
        {match.stadium && (
          <span className="match-row__stadium" title={match.stadium}>
            📍 {match.stadium}
          </span>
        )}
      </div>

      {/* Column 3: Actions (Star & Calendar or Live Badge) */}
      <div className="match-row__actions">
        {isLive && <StatusBadge status="live" lang={lang} />}
        {isUpcoming && (
          <button 
            className={`match-row__star-btn ${isStarred ? 'match-row__star-btn--active' : ''}`}
            onClick={() => onToggleStar(match.id)}
            title={isStarred ? (lang === 'pt' ? 'Remover dos favoritos' : 'Remove from favorites') : (lang === 'pt' ? 'Adicionar aos favoritos' : 'Add to favorites')}
          >
            ★
          </button>
        )}
        {isUpcoming && (
          <a 
            className="match-row__calendar-btn"
            href={getGoogleCalendarLink(match)}
            target="_blank"
            rel="noopener noreferrer"
            title={lang === 'pt' ? 'Adicionar ao Google Agenda' : 'Add to Google Calendar'}
          >
            📅
          </a>
        )}
      </div>

      {/* Column 2: Teams */}
      <div className="match-row__teams-col">
        <span className="match-row__team match-row__team--home" title={match.home_team}>
          {match.home_team}
        </span>
        <span className="match-row__vs">vs</span>
        <span className="match-row__team match-row__team--away" title={match.away_team}>
          {match.away_team}
        </span>
      </div>

      {/* Column 4: Channel Badges */}
      <div className="match-row__channels">
        {match.channels.map((ch) => (
          <ChannelBadge key={ch} channel={ch} streamUrl={match.stream_url} />
        ))}
      </div>
    </article>
  );
}

export default memo(MatchCard);
