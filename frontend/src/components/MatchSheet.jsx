/** Everything about one game: where to watch, following the teams, calendar, sharing, sources. */
import Dialog from './Dialog';
import ChannelPill from './ChannelPill';
import Icon from './Icon';
import { translateCompetition, translateTeam } from '../utils/translate';
import { getGoogleCalendarLink, getMatchStatus, isBroadcastTime } from '../utils/matchUtils';
import { isNationTeam } from '../utils/nations';
import { shortCompetition } from '../utils/sports';

function startsIn(kickoff, pt) {
  const mins = Math.round((Date.parse(kickoff) - Date.now()) / 60000);
  if (mins <= 0) return pt ? 'A começar' : 'Starting';
  if (mins < 60) return pt ? `Começa daqui a ${mins} min` : `Starts in ${mins} min`;
  const h = Math.round(mins / 60);
  if (h < 24) return pt ? `Começa daqui a ${h} h` : `Starts in ${h} h`;
  const d = Math.round(h / 24);
  return pt ? `Daqui a ${d} ${d === 1 ? 'dia' : 'dias'}` : `In ${d} ${d === 1 ? 'day' : 'days'}`;
}

export default function MatchSheet({ match, channels, open, onClose, lang, timezone, preferences, onToggleTeam }) {
  const pt = lang === 'pt';
  const locale = pt ? 'pt-PT' : 'en-GB';
  const kickoff = new Date(match.kickoff_time);
  const live = getMatchStatus(match.kickoff_time, match.status) === 'live';
  const time = kickoff.toLocaleTimeString(locale, { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false });
  const date = kickoff.toLocaleDateString(locale, { timeZone: timezone, weekday: 'long', day: 'numeric', month: 'long' });
  const home = translateTeam(match.home_team, lang);
  const away = translateTeam(match.away_team, lang);
  const teamKey = name => (isNationTeam(name) ? 'favoriteNations' : 'favoriteTeams');
  const sources = [...new Map((match.broadcast_evidence || [])
    .filter(e => e.status === 'accepted' && /^https?:\/\//i.test(e.source_url || ''))
    .map(e => [e.source_url, e])).values()];
  const canShare = typeof navigator !== 'undefined' && !!navigator.share;
  const share = () => navigator.share({
    title: `${home} – ${away}`,
    text: `${home} – ${away}, ${date}, ${time}. ${channels.join(', ')}`,
    url: 'https://tiagofdias.github.io/MATCH-FINDER/',
  }).catch(() => {}); // Closing the share menu is not an error.

  return (
    <Dialog open={open} onClose={onClose} className="sheet" closeLabel={pt ? 'Fechar' : 'Close'}
      eyebrow={match.competition ? shortCompetition(translateCompetition(match.competition, lang)) : (pt ? 'Jogo particular' : 'Friendly')}
      title={<><span>{home}</span> <span>{away}</span></>}>
      <p className="sheet__when"><b>{time}</b> {date}<br />
        <span className={live ? 'is-live' : 'muted'}>{live ? (pt ? 'A decorrer agora' : 'In progress') : startsIn(match.kickoff_time, pt)}</span></p>
      {isBroadcastTime(match) && <p className="muted">
        {pt ? 'A hora é a do início da transmissão; o jogo pode começar uns minutos depois.' : 'The time is when the broadcast starts; the game may kick off a few minutes later.'}</p>}

      <div className="sheet__channels">{channels.map(ch => <ChannelPill key={ch} channel={ch} lang={lang} variant="wide"
        streamUrl={match.broadcast_urls?.[ch] || match.stream_url} exactStreamUrl={match.broadcast_urls?.[ch]} offer={match.free_channels?.[ch]} />)}</div>
      {channels.filter(ch => match.free_channels?.[ch]?.account).map(ch => {
        const brand = ch.replace(/ App$/, '');
        return <p key={ch} className="muted">{pt ? `Na ${brand}, este jogo é grátis só na app e no site. Basta criar uma conta gratuita, sem subscrição.`
          : `On ${brand}, this game is free only in the app and website. All you need is a free account, no subscription.`}</p>;
      })}

      <div className="sheet__actions">
        {[[match.home_team, home], [match.away_team, away]].map(([name, shown]) => {
          const on = preferences[teamKey(name)].includes(name);
          return <button key={name} type="button" className="btn" aria-pressed={on} onClick={() => onToggleTeam(teamKey(name), name)}>
            <Icon name={on ? 'check' : 'star'} size={17} />{on ? (pt ? `A seguir ${shown}` : `Following ${shown}`) : (pt ? `Seguir ${shown}` : `Follow ${shown}`)}</button>;
        })}
        {!live && <a className="btn" href={getGoogleCalendarLink(match)} target="_blank" rel="noopener noreferrer">
          <Icon name="calendar" size={17} />{pt ? 'Pôr no calendário' : 'Add to calendar'}</a>}
        {canShare && <button type="button" className="btn" onClick={share}><Icon name="share" size={17} />{pt ? 'Partilhar' : 'Share'}</button>}
      </div>

      {(sources.length > 0 || match.kickoff_source_url) && <p className="sheet__sources">{pt ? 'Confirmar em' : 'Check at'}{' '}
        {sources.map(e => <a key={e.source_url} href={e.source_url} target="_blank" rel="noopener noreferrer">{e.source === 'tv_guide' ? (pt ? 'guia de TV' : 'TV guide') : e.source}</a>)}
        {match.kickoff_source_url && <a href={match.kickoff_source_url} target="_blank" rel="noopener noreferrer">{pt ? 'ficha do jogo' : 'fixture page'}</a>}
      </p>}
    </Dialog>
  );
}
