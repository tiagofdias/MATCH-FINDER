import { useEffect, useMemo, useState } from 'react';
import MatchCard from '../components/MatchCard';
import Icon from '../components/Icon';
import { matchMatchesQuery, sportLabel, translateCompetition } from '../utils/translate';
import { isChannelCanalAberto } from '../utils/channels';
import { getMatchStatus } from '../utils/matchUtils';
import { isFollowedMatch } from '../utils/preferences';
import { SPORT_ICONS, orderSports, dayKey, dayLabel } from '../utils/sports';

export default function MatchesView({ matches, lang, timezone, preferences, onToggleStar, lastUpdate }) {
  const pt = lang === 'pt';
  const [sport, setSport] = useState('Futebol');
  const [gender, setGender] = useState('Masculino');
  const [day, setDay] = useState(null);
  const [freeOnly, setFreeOnly] = useState(false);
  const [competition, setCompetition] = useState('');
  const [query, setQuery] = useState('');
  // Phones show the games sooner by folding the extra filters; wide screens show everything.
  const [wide] = useState(() => { try { return window.matchMedia('(min-width: 46rem)').matches; } catch { return true; } });
  const activeFilters = [query.trim(), competition, freeOnly].filter(Boolean).length;

  const sportCounts = useMemo(() => {
    const counts = {};
    for (const m of matches) counts[m.sport] = (counts[m.sport] || 0) + 1;
    return counts;
  }, [matches]);
  const sports = orderSports(sportCounts);
  useEffect(() => { if (sports.length && !sports.includes(sport)) setSport(sports[0]); }, [sports, sport]);

  const genders = useMemo(() => {
    const set = new Set(matches.filter(m => m.sport === sport).map(m => m.gender));
    return ['Masculino', 'Feminino'].filter(g => set.has(g));
  }, [matches, sport]);
  useEffect(() => { if (genders.length && !genders.includes(gender)) setGender(genders[0]); }, [genders, gender]);

  const inCategory = useMemo(() => matches.filter(m => m.sport === sport && (genders.length < 2 || m.gender === gender)
    && (!freeOnly || m.channels.some(isChannelCanalAberto))), [matches, sport, gender, genders.length, freeOnly]);

  const competitions = useMemo(() => [...new Set(inCategory.map(m => m.competition).filter(Boolean))]
    .sort((a, b) => translateCompetition(a, lang).localeCompare(translateCompetition(b, lang), 'pt')), [inCategory, lang]);
  useEffect(() => { if (competition && !competitions.includes(competition)) setCompetition(''); }, [competitions, competition]);

  const filtered = useMemo(() => inCategory.filter(m => (!competition || m.competition === competition)
    && (!query.trim() || matchMatchesQuery(m, query, lang))), [inCategory, competition, query, lang]);

  const days = useMemo(() => {
    const counts = {};
    for (const m of filtered) { const k = dayKey(m.kickoff_time, timezone); counts[k] = (counts[k] || 0) + 1; }
    return Object.keys(counts).sort().map(k => ({ key: k, count: counts[k] }));
  }, [filtered, timezone]);
  useEffect(() => {
    if (!days.length) return;
    if (!day || !days.some(d => d.key === day)) setDay(days[0].key);
  }, [days, day]);

  // A search or a chosen competition shows every day; otherwise one day at a time.
  const showAllDays = !!query.trim() || !!competition;
  const visible = showAllDays ? filtered : filtered.filter(m => dayKey(m.kickoff_time, timezone) === day);
  const live = visible.filter(m => getMatchStatus(m.kickoff_time, m.status) === 'live');
  const upcoming = visible.filter(m => getMatchStatus(m.kickoff_time, m.status) !== 'live');
  const byDay = useMemo(() => {
    const groups = new Map();
    for (const m of upcoming) { const k = dayKey(m.kickoff_time, timezone); if (!groups.has(k)) groups.set(k, []); groups.get(k).push(m); }
    return [...groups.entries()];
  }, [upcoming, timezone]);

  const card = m => <MatchCard key={m.id} match={m} lang={lang} timezone={timezone}
    followed={isFollowedMatch(m, preferences)} starred={preferences.starredMatches.includes(m.id)} onToggleStar={onToggleStar} />;
  const updated = lastUpdate ? new Date(lastUpdate).toLocaleString(pt ? 'pt-PT' : 'en-GB', { timeZone: timezone, weekday: 'long', hour: '2-digit', minute: '2-digit' }) : null;
  const stale = lastUpdate && Date.now() - Date.parse(lastUpdate) > 12 * 3600000;

  return (
    <>
      <h1 className="page-title">{pt ? 'Jogos na televisão' : 'Games on TV'}</h1>
      <p className="page-intro">{pt ? 'Escolha o dia e o desporto. Em cada jogo vê o canal onde dá.' : 'Choose a day and a sport. Each game shows the channel it is on.'}</p>
      {stale && <p className="notice notice--warn" role="status">{pt ? `A lista não é atualizada desde ${updated}. Os jogos podem ter mudado.` : `The list has not been updated since ${updated}. Games may have changed.`}</p>}

      <div className="panel">
        <div>
          <p className="panel__label" id="label-sport">{pt ? 'Desporto' : 'Sport'}</p>
          <div className="choices choices--scroll" role="group" aria-labelledby="label-sport">
            {sports.map(s => <button key={s} type="button" className="choice" aria-pressed={s === sport} onClick={() => setSport(s)}>
              <span aria-hidden="true">{SPORT_ICONS[s] || '🏅'}</span>{sportLabel(s, lang)}</button>)}
          </div>
        </div>
        {genders.length > 1 && <div>
          <p className="panel__label" id="label-gender">{pt ? 'Equipas' : 'Teams'}</p>
          <div className="choices" role="group" aria-labelledby="label-gender">
            {genders.map(g => <button key={g} type="button" className="choice" aria-pressed={g === gender} onClick={() => setGender(g)}>
              {g === 'Masculino' ? (pt ? 'Homens' : 'Men') : (pt ? 'Mulheres' : 'Women')}</button>)}
          </div>
        </div>}
        {!showAllDays && days.length > 0 && <div>
          <p className="panel__label" id="label-day">{pt ? 'Dia' : 'Day'}</p>
          <div className="choices choices--scroll" role="group" aria-labelledby="label-day">
            {days.map(d => <button key={d.key} type="button" className="choice choice--day" aria-pressed={d.key === day} onClick={() => setDay(d.key)}>
              <span>{dayLabel(d.key, lang, timezone)}</span>
              <small>{d.count} {pt ? (d.count === 1 ? 'jogo' : 'jogos') : (d.count === 1 ? 'game' : 'games')}</small>
            </button>)}
          </div>
        </div>}
        <details className="more-filters" open={wide || activeFilters > 0}>
        <summary><Icon name="search" size={20} />{pt ? 'Procurar e mais filtros' : 'Search and more filters'}
          {activeFilters > 0 && <span className="more-filters__count">{activeFilters}</span>}</summary>
        <div className="toolbar">
          <label className="field">{pt ? 'Procurar equipa ou canal' : 'Search team or channel'}
            <span className="search"><Icon name="search" size={20} />
              <input className="input" type="search" value={query} onChange={e => setQuery(e.target.value)} placeholder={pt ? 'Ex.: Benfica, SPORT TV' : 'E.g. Benfica, SPORT TV'} /></span>
          </label>
          <label className="field">{pt ? 'Competição' : 'Competition'}
            <select className="select" value={competition} onChange={e => setCompetition(e.target.value)}>
              <option value="">{pt ? 'Todas as competições' : 'All competitions'}</option>
              {competitions.map(c => <option key={c} value={c}>{translateCompetition(c, lang)}</option>)}
            </select>
          </label>
          <label className="switch"><input type="checkbox" checked={freeOnly} onChange={e => setFreeOnly(e.target.checked)} />
            {pt ? 'Só canais grátis' : 'Free channels only'}</label>
        </div>
        </details>
        {activeFilters > 0 && <button type="button" className="btn btn--small" style={{ justifySelf: 'start' }}
          onClick={() => { setQuery(''); setCompetition(''); setFreeOnly(false); }}>
          <Icon name="close" size={18} />{pt ? 'Limpar filtros' : 'Clear filters'}</button>}
      </div>

      {live.length > 0 && <section className="section" aria-labelledby="live-title">
        <h2 className="section__title" id="live-title"><span className="live-badge">{pt ? 'Em direto agora' : 'Live now'}</span></h2>
        <div className="match-list">{live.map(card)}</div>
      </section>}

      {byDay.map(([key, list]) => <section key={key} aria-label={dayLabel(key, lang, timezone)}>
        <h2 className="day-heading">{dayLabel(key, lang, timezone)}</h2>
        <div className="match-list">{list.map(card)}</div>
      </section>)}

      {visible.length === 0 && <div className="empty section">
        <span className="empty__icon" aria-hidden="true">📺</span>
        <p><strong>{pt ? 'Não há jogos com estas escolhas.' : 'No games match these choices.'}</strong></p>
        <p className="muted">{pt ? 'Experimente outro dia, outro desporto ou limpe os filtros.' : 'Try another day, another sport, or clear the filters.'}</p>
      </div>}

      {updated && !stale && <p className="muted section">{pt ? `Lista atualizada ${updated}.` : `List updated ${updated}.`}</p>}
    </>
  );
}
