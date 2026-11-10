import Icon from './Icon';
import { translateTeam, translateCompetition } from '../utils/translate';

export default function MatchOverview({ matches, lang, timezone, liveCount, onExplore }) {
  const next = matches.find(m => new Date(m.kickoff_time).getTime() > Date.now()) || matches[0];
  const channels = new Set(matches.flatMap(m => m.channels || []));
  const pt = lang === 'pt';
  const date = next && new Date(next.kickoff_time);
  return <div className="mf-overview">
    <div className="mf-overview__heading">
      <div><p className="mf-eyebrow">{pt ? 'O TEU GUIA DE DESPORTO' : 'YOUR SPORTS WATCH GUIDE'}</p>
        <h1>{pt ? 'O jogo começa aqui.' : 'Never miss a moment.'}</h1>
        <p className="mf-overview__sub">{pt ? 'Todos os jogos. Todos os canais. Um só lugar.' : 'Every match. Every channel. All in one place.'}</p></div>
      <span className="mf-overview__timezone"><Icon name="globe" size={16} />{timezone.split('/').pop().replace(/_/g, ' ')}</span>
    </div>
    <section className="mf-feature" aria-label={pt ? 'Destaque' : 'Featured match'}>
      <div className="mf-feature__pitch" aria-hidden="true"><i /><span /><b /></div>
      <div className="mf-feature__copy">
        <span className="mf-feature__eyebrow"><span className="mf-feature__dot" />{pt ? 'O TEU LUGAR NA PRIMEIRA FILA' : 'YOUR FRONT-ROW SEAT'}</span>
        <h2>{pt ? <>Mais jogo.<br />Menos procura.</> : <>More game.<br />Less searching.</>}</h2>
        <p>{pt ? 'Descobre onde ver o próximo grande momento.' : 'Find where to watch your next big moment.'}</p>
        <button type="button" onClick={onExplore}>{pt ? 'Explorar os jogos' : 'Explore the schedule'}<Icon name="arrow" size={18} /></button>
      </div>
      {next && <div className="mf-feature__fixture">
        <div className="mf-feature__fixture-top"><span>{pt ? 'A SEGUIR NO TEU GUIA' : 'NEXT IN YOUR GUIDE'}</span><Icon name="play" size={18} /></div>
        <p className="mf-feature__competition">{translateCompetition(next.competition || next.sport, lang)}</p>
        <div className="mf-feature__teams"><strong>{translateTeam(next.home_team, lang)}</strong><span>vs</span><strong>{translateTeam(next.away_team, lang)}</strong></div>
        <div className="mf-feature__fixture-bottom"><span><Icon name="calendar" size={15} />{date.toLocaleDateString(pt ? 'pt-PT' : 'en-GB', { timeZone: timezone, day: 'numeric', month: 'short' })}</span>
          <strong>{date.toLocaleTimeString('en-GB', { timeZone: timezone, hour: '2-digit', minute: '2-digit' })}</strong></div>
        <div className="mf-feature__broadcasters">{next.channels.join(' · ')}</div>
      </div>}
    </section>
    <div className="mf-quickstats" aria-label={pt ? 'Resumo do calendário' : 'Schedule overview'}>
      <div><span className="mf-quickstats__icon"><Icon name="calendar" /></span><strong>{matches.length}</strong><span>{pt ? 'jogos no calendário' : 'matches to discover'}</span></div>
      <div><span className="mf-quickstats__icon"><Icon name="play" /></span><strong>{channels.size}</strong><span>{pt ? 'canais e plataformas' : 'channels & platforms'}</span></div>
      <div><span className="mf-quickstats__icon mf-quickstats__icon--live"><span /></span><strong>{liveCount}</strong><span>{pt ? 'jogos em direto' : 'matches live now'}</span></div>
    </div>
  </div>;
}
