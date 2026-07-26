/**
 * MatchCard — large, scannable fixture card.
 * Home vs Away on a clear line, time/countdown/status at the top,
 * big favourite/calendar targets on the right (Fitts), channels below.
 */
import { memo, useMemo } from 'react';
import ChannelPill from './ChannelPill';
import { translateCompetition, translateTeam } from '../utils/translate';
import { isChannelCanalAberto } from '../utils/channels';
import { getGoogleCalendarLink, getCountdownText, getMatchStatus } from '../utils/matchUtils';

function MatchCard({ match, timezone, lang = 'pt', isStarred, onToggleStar, hideLiveBadge = false }) {
  const timeStr = useMemo(
    () =>
      new Date(match.kickoff_time).toLocaleTimeString(lang === 'pt' ? 'pt-PT' : 'en-GB', {
        timeZone: timezone,
        hour: '2-digit',
        minute: '2-digit',
        hour12: false,
      }),
    [match.kickoff_time, timezone, lang]
  );

  const status = useMemo(
    () => getMatchStatus(match.kickoff_time, match.status),
    [match.kickoff_time, match.status]
  );
  const isLive = status === 'live';
  const isUpcoming = status === 'upcoming';

  const countdown = useMemo(
    () => (isUpcoming ? getCountdownText(match.kickoff_time, lang) : null),
    [isUpcoming, match.kickoff_time, lang]
  );

  // LivemodeTV first, then other free-to-air, then paid.
  const sortedChannels = useMemo(() => {
    const livemode = [];
    const free = [];
    const paid = [];
    for (const ch of match.channels) {
      if (ch.toUpperCase().trim() === 'LIVEMODETV') {
        livemode.push(ch);
      } else if (isChannelCanalAberto(ch)) {
        free.push(ch);
      } else {
        paid.push(ch);
      }
    }
    return [...livemode, ...free, ...paid];
  }, [match.channels]);

  const homeTeam = translateTeam(match.home_team, lang);
  const awayTeam = translateTeam(match.away_team, lang);

  const compLabel = match.competition
    ? translateCompetition(match.competition, lang)
    : lang === 'pt'
    ? 'Jogo Particular'
    : 'Friendly Match';

  const favLabel = isStarred
    ? lang === 'pt'
      ? 'Remover dos favoritos'
      : 'Remove from favourites'
    : lang === 'pt'
    ? 'Adicionar aos favoritos'
    : 'Add to favourites';
  const calLabel = lang === 'pt' ? 'Adicionar ao Google Agenda' : 'Add to Google Calendar';
  const vsText = lang === 'pt' ? 'contra' : 'versus';
  const ariaLabel = `${timeStr} · ${homeTeam} ${vsText} ${awayTeam} · ${compLabel}${
    isLive ? (lang === 'pt' ? ' · Em direto' : ' · Live now') : ''
  }`;

  return (
    <article
      className={`mf-card ${isLive ? 'mf-card--live' : ''} ${isStarred ? 'mf-card--fav' : ''}`}
      id={`match-${match.id}`}
      aria-label={ariaLabel}
    >
      <div className="mf-card__head">
        <span className="mf-card__kick">{timeStr}</span>
        {countdown && <span className="mf-card__countdown">{countdown}</span>}

        {isLive && !hideLiveBadge && (
          <span className="mf-live">
            <span className="mf-live__dot" aria-hidden="true" />
            {lang === 'pt' ? 'AO VIVO' : 'LIVE'}
          </span>
        )}

        <div className="mf-card__actions">
          {isUpcoming && (
            <button
              className={`mf-star ${isStarred ? 'mf-star--active' : ''}`}
              onClick={() => onToggleStar(match.id)}
              aria-pressed={isStarred}
              aria-label={favLabel}
              title={favLabel}
            >
              ★
            </button>
          )}
          {isUpcoming && (
            <a
              className="mf-cal"
              href={getGoogleCalendarLink(match)}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={calLabel}
              title={calLabel}
            >
              <span aria-hidden="true">📅</span>
            </a>
          )}
        </div>
      </div>

      <div className="mf-teams">
        {homeTeam && !awayTeam ? (
          <span className="mf-team__name mf-team__name--single">{homeTeam}</span>
        ) : (
          <>
            <span className="mf-team__name">{homeTeam}</span>
            <span className="mf-vs" aria-hidden="true">vs</span>
            <span className="mf-team__name">{awayTeam}</span>
          </>
        )}
      </div>

      <div className="mf-meta">
        <span className="mf-meta__comp">{compLabel}</span>
        {match.stage && (
          <>
            <span className="mf-meta__dot" aria-hidden="true">·</span>
            <span className="mf-stage-badge">{match.stage}</span>
          </>
        )}
        {match.stadium && (
          <>
            <span className="mf-meta__dot" aria-hidden="true">·</span>
            <span title={match.stadium}>📍 {match.stadium}</span>
          </>
        )}
      </div>

      <div className="mf-channels">
        <span className="mf-sr-only">{lang === 'pt' ? 'Canais' : 'Channels'}:</span>
        {sortedChannels.map((ch) => (
          <ChannelPill key={ch} channel={ch} streamUrl={match.stream_url} lang={lang} />
        ))}
      </div>
    </article>
  );
}

export default memo(MatchCard);
