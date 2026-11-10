/**
 * MatchCard — large, scannable fixture card.
 * Home vs Away on a clear line, time/countdown/status at the top,
 * big favourite/calendar targets on the right (Fitts), channels below.
 */
import { memo, useMemo } from 'react';
import ChannelPill from './ChannelPill';
import Icon from './Icon';
import { translateCompetition, translateTeam, sportLabel, genderLabel } from '../utils/translate';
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
  const initials = name => name.split(/\s+/).filter(w => !['FC', 'SC', 'SL', 'CF', 'CD'].includes(w)).slice(0, 2).map(w => w[0]).join('').toUpperCase();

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
  // Youth and senior fixtures of the same clubs otherwise look identical.
  const squadLabel = match.squad ? (lang === 'pt' ? match.squad : match.squad.replace(/^Sub-/, 'U')) : null;
  const ariaLabel = `${timeStr} · ${homeTeam} ${vsText} ${awayTeam}${squadLabel ? ` (${squadLabel})` : ''} · ${compLabel}${
    isLive ? (lang === 'pt' ? ' · Em direto' : ' · Live now') : ''
  }`;

  return (
    <article
      className={`mf-card ${isLive ? 'mf-card--live' : ''} ${isStarred ? 'mf-card--fav' : ''}`}
      id={`match-${match.id}`}
      aria-label={ariaLabel}
    >
      <div className="mf-card__head">
        <span className="mf-card__kick"><span className="mf-card__kick-label">{lang === 'pt' ? 'INÍCIO' : 'KICKOFF'}</span>{timeStr}</span>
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
              <Icon name="star" size={18} />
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
              <Icon name="calendar" size={18} />
            </a>
          )}
        </div>
      </div>

      <div className="mf-teams">
        {homeTeam && !awayTeam ? (
          <span className="mf-team__name mf-team__name--single">{homeTeam}</span>
        ) : (
          <>
            <span className="mf-team"><span className="mf-team__crest" aria-hidden="true">{initials(homeTeam)}</span><span className="mf-team__name">{homeTeam}</span></span>
            <span className="mf-vs" aria-hidden="true">vs</span>
            <span className="mf-team"><span className="mf-team__crest mf-team__crest--away" aria-hidden="true">{initials(awayTeam)}</span><span className="mf-team__name">{awayTeam}</span></span>
          </>
        )}
        {squadLabel && <span className="mf-squad-badge" title={lang === 'pt' ? 'Escalão' : 'Squad'}>{squadLabel}</span>}
      </div>

      <div className="mf-meta">
        <span className="mf-match-category">{sportLabel(match.sport, lang)} · {genderLabel(match.gender, lang)}</span>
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
        <span className="mf-channels__label"><Icon name="play" size={15} />{lang === 'pt' ? 'Onde ver' : 'Watch on'}</span>
        {sortedChannels.map((ch) => (
          <ChannelPill key={ch} channel={ch} streamUrl={match.broadcast_urls?.[ch] || match.stream_url} exactStreamUrl={match.broadcast_urls?.[ch]} lang={lang} />
        ))}
      </div>
      {match.broadcast_evidence?.length > 0 && <details className="mf-broadcast-evidence">
        <summary>{lang === 'pt' ? 'Fontes da transmissão' : 'Broadcast sources'}</summary>
        <ul>{[...new Map(match.broadcast_evidence.filter(e => e.status === 'accepted' && /^https?:\/\//i.test(e.source_url || '')).map(e => [`${e.channel}|${e.source_url}`, e])).values()].map(e => <li key={`${e.channel}|${e.source_url}`}>
          <a href={e.source_url} target="_blank" rel="noopener noreferrer">{e.channel} · {e.source}</a>
        </li>)}</ul>
        {match.kickoff_source_url && <a href={match.kickoff_source_url} target="_blank" rel="noopener noreferrer">{lang === 'pt' ? 'Consultar horário e modalidade do jogo' : 'Check fixture kickoff and sport'}</a>}
      </details>}
    </article>
  );
}

export default memo(MatchCard);
