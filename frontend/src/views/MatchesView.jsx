import { useEffect, useMemo, useState } from 'react';
import MatchRow from '../components/MatchRow';
import MatchFilters from '../components/MatchFilters';
import ChannelPill from '../components/ChannelPill';
import ArticleReader from '../components/ArticleReader';
import { timeAgo } from '../components/NewsCard';
import Icon from '../components/Icon';
import { sportLabel, translateCompetition, translateTeam } from '../utils/translate';
import { filterMatches } from '../utils/matchFilters';
import { guideDays } from '../utils/guideDays';
import { isChannelCanalAberto } from '../utils/channels';
import { getMatchStatus } from '../utils/matchUtils';
import { isFollowedMatch } from '../utils/preferences';
import { orderSports, sportColor, dayKey, dayLabel, shortCompetition } from '../utils/sports';

const hourOf = (iso, timezone) => new Date(iso).toLocaleTimeString('en-GB', { timeZone: timezone, hour: '2-digit', hourCycle: 'h23' }).slice(0, 2);

function countdown(iso, pt) {
  const mins = Math.round((Date.parse(iso) - Date.now()) / 60000);
  if (mins < 60) return pt ? `daqui a ${Math.max(mins, 1)} min` : `in ${Math.max(mins, 1)} min`;
  const h = Math.floor(mins / 60);
  if (h < 24) return pt ? `daqui a ${h} h` : `in ${h} h`;
  const d = Math.round(h / 24);
  return pt ? `daqui a ${d} ${d === 1 ? 'dia' : 'dias'}` : `in ${d} ${d === 1 ? 'day' : 'days'}`;
}

/** The next game as a ticket: what most visitors came for, at a glance. */
function Ticket({ match, lang, timezone }) {
  const pt = lang === 'pt';
  const locale = pt ? 'pt-PT' : 'en-GB';
  const live = getMatchStatus(match.kickoff_time, match.status) === 'live';
  const d = new Date(match.kickoff_time);
  const channels = [...match.channels].sort((a, b) => Number(isChannelCanalAberto(b)) - Number(isChannelCanalAberto(a)));
  return (
    <article className="ticket" style={{ '--sport': sportColor(match.sport) }} aria-label={pt ? 'Próximo jogo' : 'Next game'}>
      <div className="ticket__main">
        <p className="ticket__kicker">{live ? <><span className="pulse" />{pt ? 'Agora em direto' : 'Live now'}</> : <>{pt ? 'Próximo jogo' : 'Next up'} · {countdown(match.kickoff_time, pt)}</>}</p>
        <p className="ticket__comp">{sportLabel(match.sport, lang)} — {shortCompetition(translateCompetition(match.competition || '', lang))}</p>
        <p className="ticket__teams">{translateTeam(match.home_team, lang)}<em>{pt ? 'contra' : 'v'}</em>{translateTeam(match.away_team, lang)}</p>
        <div className="ticket__channels">{channels.map(ch => <ChannelPill key={ch} channel={ch} lang={lang}
          streamUrl={match.broadcast_urls?.[ch] || match.stream_url} exactStreamUrl={match.broadcast_urls?.[ch]} />)}</div>
      </div>
      <div className="ticket__stub">
        <span className="ticket__day">{dayLabel(dayKey(match.kickoff_time, timezone), lang, timezone)}</span>
        <span className="ticket__time">{d.toLocaleTimeString(locale, { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false })}</span>
      </div>
    </article>
  );
}

export default function MatchesView({ matches, news, lang, timezone, preferences, onToggleTeam, lastUpdate, onGo }) {
  const pt = lang === 'pt';
  const [sport, setSport] = useState('Futebol');
  const [competition, setCompetition] = useState('');
  const [channelMode, setChannelMode] = useState('all');
  const today = dayKey(new Date().toISOString(), timezone);
  const [day, setDay] = useState(today);
  const [dayPage, setDayPage] = useState(0);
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
  const maxPage = Math.floor((days.length - 1) / 7);
  const currentPage = Math.min(dayPage, maxPage);
  const shownDays = days.slice(currentPage * 7, currentPage * 7 + 7);
  useEffect(() => {
    if (dayPage > maxPage) { setDayPage(maxPage); setDay(days[maxPage * 7].key); }
    else if (day < today) { setDayPage(0); setDay(today); }
  }, [dayPage, maxPage, days, day, today]);
  const moveDays = direction => {
    const page = Math.max(0, Math.min(maxPage, currentPage + direction));
    setDayPage(page);
    setDay(days[page * 7].key);
  };

  const visible = filtered.filter(m => dayKey(m.kickoff_time, timezone) === day);
  const hasDayMatches = inSport.some(m => dayKey(m.kickoff_time, timezone) === day);
  const nextAvailableDay = days.find(d => d.key > day && d.count > 0);
  const openNextAvailableDay = () => {
    setDay(nextAvailableDay.key);
    setDayPage(Math.floor(days.findIndex(d => d.key === nextAvailableDay.key) / 7));
  };
  const sportText = sport === 'all' ? '' : ` ${pt ? 'de' : 'of'} ${sportLabel(sport, lang).toLocaleLowerCase(pt ? 'pt-PT' : 'en-GB')}`;
  const emptyTitle = hasDayMatches
    ? (pt ? 'Nenhum jogo corresponde aos filtros neste dia.' : 'No games match your filters on this day.')
    : day === today
      ? (pt ? `Hoje já não há jogos${sportText} na TV.` : `No more ${sport === 'all' ? '' : `${sportLabel(sport, lang).toLowerCase()} `}games on TV today.`)
      : (pt ? `Não há jogos${sportText} na TV neste dia.` : `No ${sport === 'all' ? '' : `${sportLabel(sport, lang).toLowerCase()} `}games on TV on this day.`);
  const live = visible.filter(m => getMatchStatus(m.kickoff_time, m.status) === 'live');

  // Group fixtures by kickoff hour within the selected calendar day.
  const stops = useMemo(() => {
    const map = new Map();
    for (const m of visible) {
      if (getMatchStatus(m.kickoff_time, m.status) === 'live') continue;
      const dk = dayKey(m.kickoff_time, timezone);
      const k = hourOf(m.kickoff_time, timezone);
      if (!map.has(k)) map.set(k, { key: k, day: dk, hour: hourOf(m.kickoff_time, timezone), matches: [] });
      map.get(k).matches.push(m);
    }
    return [...map.values()];
  }, [visible, timezone]);

  const next = useMemo(() => visible.find(m => getMatchStatus(m.kickoff_time, m.status) !== 'finished'), [visible]);
  const mine = useMemo(() => matches.filter(m => isFollowedMatch(m, preferences)).slice(0, 4), [matches, preferences]);
  const headlines = (news?.articles || []).filter(a => sport === 'all' || a.sport === sport).slice(0, 5);

  const row = m => <MatchRow key={m.id} match={m} lang={lang} timezone={timezone} preferences={preferences}
    onToggleTeam={onToggleTeam} showSport={sport === 'all'} />;
  const updated = lastUpdate && new Date(lastUpdate).toLocaleString(pt ? 'pt-PT' : 'en-GB', { timeZone: timezone, day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const stale = lastUpdate && Date.now() - Date.parse(lastUpdate) > 12 * 3600000;
  const time = iso => new Date(iso).toLocaleTimeString(pt ? 'pt-PT' : 'en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit', hour12: false });
  const n = (k, one, many) => `${k} ${k === 1 ? one : many}`;
  const weekday = key => new Date(`${key}T12:00:00Z`).toLocaleDateString(pt ? 'pt-PT' : 'en-GB', { timeZone: 'UTC', weekday: 'short' }).replace('.', '');
  const dayNum = key => Number(key.slice(8));
  const month = key => new Date(`${key}T12:00:00Z`).toLocaleDateString(pt ? 'pt-PT' : 'en-GB', { timeZone: 'UTC', month: 'short' }).replace('.', '');
  const rel = key => { const l = dayLabel(key, lang, timezone); return /^(Hoje|Amanhã|Today|Tomorrow)$/.test(l) ? l : null; };

  return (
    <>
      <header className="guide-heading"><h1>{pt ? 'Jogos na TV' : 'Games on TV'}</h1><span>{filtered.length} {pt ? 'jogos' : 'games'}</span></header>
      <MatchFilters lang={lang} sports={sports} sport={sport} onSport={setSport} competitions={competitions} competition={competition} onCompetition={setCompetition} channelMode={channelMode} onChannelMode={setChannelMode} query={query} onQuery={setQuery} />

      <nav className="date-pager" aria-label={pt ? 'Dia' : 'Day'}>
        <button type="button" className="date-arrow" disabled={currentPage === 0} onClick={() => moveDays(-1)} aria-label={pt ? 'Sete dias anteriores' : 'Previous seven days'}><Icon name="back" size={18} /></button>
        <div className="dates">
        {shownDays.map(d => <button key={d.key} type="button" className="date" aria-pressed={d.key === day} onClick={() => setDay(d.key)}
          aria-label={`${dayLabel(d.key, lang, timezone)}, ${n(d.count, pt ? 'jogo' : 'game', pt ? 'jogos' : 'games')}`}>
          <span className="date__wd">{rel(d.key) || weekday(d.key)}</span>
          <span className="date__wd-mobile" aria-hidden="true">{d.key === today ? (pt ? 'Hoje' : 'Today') : weekday(d.key).slice(0, 3)}</span>
          <span className="date__num">{dayNum(d.key)}</span>
          <span className="date__mo">{month(d.key)}<span className="date__count"> · {d.count}</span></span>
        </button>)}
        </div>
        <button type="button" className="date-arrow date-arrow--next" disabled={currentPage === maxPage} onClick={() => moveDays(1)} aria-label={pt ? 'Sete dias seguintes' : 'Next seven days'}><Icon name="back" size={18} /></button>
      </nav>

      {stale && <p className="notice" role="status">{pt ? `Atenção: a lista não é atualizada desde ${updated}.` : `Note: not updated since ${updated}.`}</p>}

      <div className="spread">
        <div className="spread__main">
          <h2 className="section-rule">
            <span>{dayLabel(day, lang, timezone)}</span>
            <small>{n(visible.length, pt ? 'jogo' : 'game', pt ? 'jogos' : 'games')}</small>
          </h2>

          {live.length > 0 && <div className="stop stop--live">
            <div className="stop__hour"><span className="pulse" />{pt ? 'Agora' : 'Now'}</div>
            <ul className="stop__list">{live.map(row)}</ul>
          </div>}

          {stops.map(s => <div key={s.key}>
            <div className="stop">
              <div className="stop__hour">{s.hour}<small>h</small></div>
              <ul className="stop__list">{s.matches.map(row)}</ul>
            </div>
          </div>)}

          {visible.length === 0 && <div className="schedule-empty" role="status">
            <Icon name="calendar" size={22} />
            <div><p className="empty__title">{emptyTitle}</p></div>
            <div className="schedule-empty__actions">
              {nextAvailableDay && <button type="button" className="btn btn--primary" onClick={openNextAvailableDay}>{pt ? 'Ver jogos' : 'View games'} · {dayLabel(nextAvailableDay.key, lang, timezone)}</button>}
              {(query || competition || freeOnly) && <button type="button" className="btn" onClick={() => { setQuery(''); setCompetition(''); setChannelMode('all'); }}>{pt ? 'Limpar filtros' : 'Clear filters'}</button>}
            </div>
          </div>}

          {updated && <p className="colophon">{pt ? `Atualizado a ${updated}. Horas de ${timezone.replace(/_/g, ' ')}.` : `Updated ${updated}. ${timezone.replace(/_/g, ' ')} time.`}</p>}
        </div>

        <aside className="spread__side">
          {next && <Ticket match={next} lang={lang} timezone={timezone} />}

          <section className="column">
            <h2 className="column__title">{pt ? 'As suas equipas' : 'Your teams'}</h2>
            {mine.length ? <ul className="agenda">{mine.map(m => <li key={m.id} style={{ '--sport': sportColor(m.sport) }}>
              <span className="agenda__when">{dayLabel(dayKey(m.kickoff_time, timezone), lang, timezone).split(',')[0]}<b>{time(m.kickoff_time)}</b></span>
              <span className="agenda__what">{translateTeam(m.home_team, lang)} v {translateTeam(m.away_team, lang)}<small>{m.channels.join(' · ')}</small></span>
            </li>)}</ul>
              : <p className="column__empty">{pt ? 'Ainda não segue nenhuma equipa. Siga as suas e os jogos delas aparecem aqui.' : 'You do not follow any team yet. Follow yours and their games appear here.'}</p>}
            <button type="button" className="link" onClick={() => onGo('favoritos')}>{mine.length ? (pt ? 'Ver todos os favoritos →' : 'All favourites →') : (pt ? 'Escolher equipas →' : 'Choose teams →')}</button>
          </section>

          {headlines.length > 0 && <section className="column">
            <h2 className="column__title">{pt ? 'Últimas' : 'Latest'}</h2>
            <ol className="briefs">{headlines.map(a => <li key={a.id}><button type="button" onClick={() => setArticle(a)}>
              <strong>{a.title}</strong><small>{a.source} · {timeAgo(a.pubDate, lang)}</small></button></li>)}</ol>
            <button type="button" className="link" onClick={() => onGo('noticias')}>{pt ? 'Todas as notícias →' : 'All news →'}</button>
          </section>}
        </aside>
      </div>

      {article && <ArticleReader article={article} lang={lang} onClose={() => setArticle(null)} />}
    </>
  );
}
