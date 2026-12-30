import { useEffect, useMemo, useRef, useState } from 'react';
import MatchRow from '../components/MatchRow';
import MatchFilters from '../components/MatchFilters';
import InstallBanner from '../components/InstallBanner';
import ArticleReader from '../components/ArticleReader';
import { timeAgo } from '../components/NewsCard';
import { sportLabel, translateTeam } from '../utils/translate';
import { filterMatches } from '../utils/matchFilters';
import { channelName, isChannelCanalAberto } from '../utils/channels';
import { guideDays } from '../utils/guideDays';
import { getMatchStatus, isBroadcastTime } from '../utils/matchUtils';
import { isFollowedMatch } from '../utils/preferences';
import { orderSports, dayKey, dayLabel, matchDetail } from '../utils/sports';

export default function MatchesView({ matches, news, lang, timezone, preferences, onToggleTeam, lastUpdate, onGo }) {
  const pt = lang === 'pt';
  const [sport, setSport] = useState('Futebol');
  const [competition, setCompetition] = useState('');
  const [channelMode, setChannelMode] = useState('all');
  const today = dayKey(new Date().toISOString(), timezone);
  const [day, setDay] = useState(today);
  const [query, setQuery] = useState('');
  const [article, setArticle] = useState(null);

  const sportCounts = useMemo(() => {
    const c = {};
    for (const m of matches) c[m.sport] = (c[m.sport] || 0) + 1;
    return c;
  }, [matches]);
  const sports = orderSports({ ...sportCounts, Futebol: sportCounts.Futebol || 0 });

  const inSport = useMemo(() => matches.filter(m => sport === 'all' || m.sport === sport), [matches, sport]);
  const competitions = useMemo(() => {
    const c = {};
    for (const m of inSport) if (m.competition) c[m.competition] = (c[m.competition] || 0) + 1;
    return Object.entries(c).sort((a, b) => b[1] - a[1]).map(([name, count]) => ({ name, count }));
  }, [inSport]);
  useEffect(() => { if (competition && !competitions.some(c => c.name === competition)) setCompetition(''); }, [competitions, competition]);

  const freeOnly = channelMode === 'free';
  const filtered = useMemo(() => filterMatches(inSport, { competition, channelMode, query, lang }), [inSport, competition, channelMode, query, lang]);

  const days = useMemo(() => {
    const c = {};
    for (const m of filtered) { const k = dayKey(m.kickoff_time, timezone); c[k] = (c[k] || 0) + 1; }
    return guideDays(today, c);
  }, [filtered, timezone, today]);
  useEffect(() => { if (!days.some(d => d.key === day)) setDay(today); }, [days, day, today]);
  const strip = useRef(null);
  useEffect(() => {
    // Keep the chosen day in view. Only the strip scrolls, never the page.
    const el = strip.current;
    const chosen = el?.querySelector('[aria-pressed="true"]');
    if (chosen) el.scrollTo({ left: chosen.offsetLeft - (el.clientWidth - chosen.clientWidth) / 2 });
  }, [day, days.length]);

  // On a phone, a sideways swipe over the list moves one day.
  const touch = useRef(null);
  const onTouchStart = e => { touch.current = e.touches.length === 1 && !e.target.closest('dialog') ? { x: e.touches[0].clientX, y: e.touches[0].clientY } : null; };
  const onTouchEnd = e => {
    if (!touch.current) return;
    const dx = e.changedTouches[0].clientX - touch.current.x;
    const dy = e.changedTouches[0].clientY - touch.current.y;
    touch.current = null;
    if (Math.abs(dx) < 70 || Math.abs(dx) < Math.abs(dy) * 2) return;
    const next = days[days.findIndex(d => d.key === day) + (dx < 0 ? 1 : -1)];
    if (next) setDay(next.key);
  };

  const visible = filtered.filter(m => dayKey(m.kickoff_time, timezone) === day);
  const hasDayMatches = inSport.some(m => dayKey(m.kickoff_time, timezone) === day);
  const nextAvailableDay = days.find(d => d.key > day && d.count > 0);
  const sportText = sport === 'all' ? '' : ` ${pt ? 'de' : 'of'} ${sportLabel(sport, lang).toLocaleLowerCase(pt ? 'pt-PT' : 'en-GB')}`;
  const emptyTitle = hasDayMatches
    ? (pt ? 'Nenhum jogo corresponde aos filtros neste dia.' : 'No games match your filters on this day.')
    : day === today
      ? (pt ? `Hoje já não há jogos${sportText} na TV.` : `No more ${sport === 'all' ? '' : `${sportLabel(sport, lang).toLowerCase()} `}games on TV today.`)
      : (pt ? `Não há jogos${sportText} na TV neste dia.` : `No ${sport === 'all' ? '' : `${sportLabel(sport, lang).toLowerCase()} `}games on TV on this day.`);
  const live = visible.filter(m => getMatchStatus(m.kickoff_time, m.status) === 'live');

  const later = visible.filter(m => !live.includes(m));

  const mine = useMemo(() => matches.filter(m => isFollowedMatch(m, preferences)).slice(0, 4), [matches, preferences]);
  const headlines = (news?.articles || []).filter(a => sport === 'all' || a.sport === sport).slice(0, 5);

  const row = m => <MatchRow key={m.id} match={m} lang={lang} timezone={timezone} preferences={preferences}
    onToggleTeam={onToggleTeam} showSport={sport === 'all'} />;
  const updated = lastUpdate && new Date(lastUpdate).toLocaleString(pt ? 'pt-PT' : 'en-GB', { timeZone: timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const stale = lastUpdate && Date.now() - Date.parse(lastUpdate) > 12 * 3600000;
  const time = iso => new Date(iso).toLocaleTimeString(pt ? 'pt-PT' : 'en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false });
  const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  const weekday = key => new Date(`${key}T12:00:00Z`).toLocaleDateString(pt ? 'pt-PT' : 'en-GB', { timeZone: 'UTC', weekday: 'short' }).replace('.', '');
  const longWeekday = key => new Date(`${key}T12:00:00Z`).toLocaleDateString(pt ? 'pt-PT' : 'en-GB', { timeZone: 'UTC', weekday: 'long' }).replace('-feira', '');
  const dayNum = key => Number(key.slice(8));
  const fullDate = key => new Date(`${key}T12:00:00Z`).toLocaleDateString(pt ? 'pt-PT' : 'en-GB', { timeZone: 'UTC', day: 'numeric', month: 'long' });
  const heading = dayLabel(day, lang, timezone);
  const isRelative = /^(Hoje|Amanhã|Today|Tomorrow)$/.test(heading);

  return (
    <>
      <nav className="days" ref={strip} aria-label={pt ? 'Dia' : 'Day'}>
        {days.map(d => <button key={d.key} type="button" className={`day ${d.count ? '' : 'day--none'}`} aria-pressed={d.key === day} onClick={() => setDay(d.key)}
          aria-label={`${dayLabel(d.key, lang, timezone)}, ${n(d.count, pt ? 'jogo' : 'game', pt ? 'jogos' : 'games')}`}>
          <span className="day__name">{d.key === today ? (pt ? 'Hoje' : 'Today') : <>{weekday(d.key).slice(0, 3)}<span className="day__rest">{weekday(d.key).slice(3)}</span></>}</span>
          <span className="day__num">{dayNum(d.key)}</span>
        </button>)}
      </nav>

      <MatchFilters title={<header className="heading">
        <h1>{isRelative ? heading : longWeekday(day)}</h1>
        <p>{fullDate(day)}, {n(visible.length, pt ? 'jogo' : 'game', pt ? 'jogos' : 'games')}</p>
      </header>} lang={lang} sports={sports} sport={sport} onSport={setSport} competitions={competitions} competition={competition} onCompetition={setCompetition} channelMode={channelMode} onChannelMode={setChannelMode} query={query} onQuery={setQuery} />

      {stale && <p className="notice" role="status">{pt ? `Atenção: a lista não é atualizada desde ${updated}.` : `Note: not updated since ${updated}.`}</p>}

      <div className="columns">
        <div className="columns__main" onTouchStart={onTouchStart} onTouchEnd={onTouchEnd}>
          <InstallBanner pt={pt} />
          {live.length > 0 && <section aria-labelledby="now">
            <h2 className="subhead subhead--live" id="now">{pt ? 'A dar agora' : 'On now'}</h2>
            <ul className="games">{live.map(row)}</ul>
          </section>}
          {later.length > 0 && <section aria-labelledby={live.length ? 'later' : undefined}>
            {live.length > 0 && <h2 className="subhead" id="later">{pt ? 'A seguir' : 'Up next'}</h2>}
            <ul className="games">{later.map(row)}</ul>
          </section>}

          {visible.length === 0 && <div className="empty" role="status">
            <p className="empty__title">{emptyTitle}</p>
            <div className="empty__actions">
              {nextAvailableDay && <button type="button" className="btn btn--primary" onClick={() => setDay(nextAvailableDay.key)}>{pt ? 'Ver jogos de' : 'See games for'} {dayLabel(nextAvailableDay.key, lang, timezone).toLowerCase()}</button>}
              {(query || competition || freeOnly) && <button type="button" className="btn" onClick={() => { setQuery(''); setCompetition(''); setChannelMode('all'); }}>{pt ? 'Limpar filtros' : 'Clear filters'}</button>}
            </div>
          </div>}

          {updated && <p className="footnote">{visible.some(m => m.channels.some(ch => isChannelCanalAberto(ch, m))) && (pt ? 'A verde, os canais grátis. ' : 'Free channels are green. ')}
            {visible.some(isBroadcastTime) && (pt ? 'Nos jogos com “Início na TV” ainda não há hora oficial: o jogo pode começar uns minutos depois. ' : 'Games marked “TV start” have no official time yet: they may kick off a few minutes later. ')}{pt ? `Atualizado a ${updated}. Horas de ${timezone.replace(/_/g, ' ')}.` : `Updated ${updated}. ${timezone.replace(/_/g, ' ')} time.`}</p>}
        </div>

        <aside className="columns__side">
          <section>
            <h2 className="subhead">{pt ? 'As suas equipas' : 'Your teams'}</h2>
            {mine.length ? <ul className="agenda">{mine.map(m => <li key={m.id}>
              <span className="agenda__when">{dayLabel(dayKey(m.kickoff_time, timezone), lang, timezone).split(/[ ,]/)[0]} <b>{time(m.kickoff_time)}</b>{isBroadcastTime(m) && (pt ? ', início da transmissão' : ', broadcast start')}</span>
              <span className="agenda__what">{translateTeam(m.home_team, lang)} – {translateTeam(m.away_team, lang)}</span>
              <span>{matchDetail(m, lang)}</span>
              <span className="muted">{m.channels.map(channelName).join(', ')}</span>
            </li>)}</ul>
              : <p className="muted">{pt ? 'Siga as suas equipas e os jogos delas aparecem aqui.' : 'Follow your teams and their games appear here.'}</p>}
            <button type="button" className="link" onClick={() => onGo('favoritos')}>{mine.length ? (pt ? 'Ver todos os favoritos' : 'All favourites') : (pt ? 'Escolher equipas' : 'Choose teams')}</button>
          </section>

          {headlines.length > 0 && <section>
            <h2 className="subhead">{pt ? 'Últimas notícias' : 'Latest news'}</h2>
            <ul className="briefs">{headlines.map(a => <li key={a.id}><button type="button" onClick={() => setArticle(a)}>
              <strong>{a.title}</strong><small>{a.source}, {timeAgo(a.pubDate, lang)}</small></button></li>)}</ul>
            <button type="button" className="link" onClick={() => onGo('noticias')}>{pt ? 'Todas as notícias' : 'All news'}</button>
          </section>}
        </aside>
      </div>

      {article && <ArticleReader article={article} lang={lang} onClose={() => setArticle(null)} />}
    </>
  );
}
