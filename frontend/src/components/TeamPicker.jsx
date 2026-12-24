import { Fragment, useMemo, useState } from 'react';
import Dialog from './Dialog';
import Icon from './Icon';
import TeamScope from './TeamScope';
import { fold } from '../utils/preferences';
import { isNationTeam, nationNames } from '../utils/nations';

/** Choose clubs and national teams to follow. Tapping a row follows or unfollows it; a new one shows what to follow of it. */
export default function TeamPicker({ open, onClose, matches, preferences, onToggle, onScope, lang }) {
  const pt = lang === 'pt';
  const [tab, setTab] = useState('clubs');
  const [query, setQuery] = useState('');
  const [added, setAdded] = useState(null);

  const { clubs, nations } = useMemo(() => {
    const names = new Set(matches.flatMap(m => [m.home_team, m.away_team]).filter(Boolean));
    const clubSet = new Set(preferences.favoriteTeams);
    const nationSet = new Set([...nationNames(), ...preferences.favoriteNations]);
    for (const name of names) (isNationTeam(name) ? nationSet : clubSet).add(name);
    const sort = arr => [...arr].sort((a, b) => a.localeCompare(b, 'pt'));
    return { clubs: sort(clubSet), nations: sort(nationSet) };
  }, [matches, preferences.favoriteTeams, preferences.favoriteNations]);

  const key = tab === 'clubs' ? 'favoriteTeams' : 'favoriteNations';
  const all = tab === 'clubs' ? clubs : nations;
  const q = fold(query);
  const shown = q ? all.filter(n => fold(n).includes(q)) : all;
  const exact = all.some(n => fold(n) === q);
  const followed = preferences[key];

  return (
    <Dialog open={open} onClose={onClose} title={pt ? 'Escolher equipas' : 'Choose teams'} closeLabel={pt ? 'Fechar' : 'Close'}>
      <div className="option-grid" role="group" aria-label={pt ? 'Tipo de equipa' : 'Team type'}>
        <button type="button" className="btn" aria-pressed={tab === 'clubs'} onClick={() => { setTab('clubs'); setQuery(''); }}>{pt ? 'Clubes' : 'Clubs'}</button>
        <button type="button" className="btn" aria-pressed={tab === 'nations'} onClick={() => { setTab('nations'); setQuery(''); }}>{pt ? 'Seleções' : 'National teams'}</button>
      </div>
      <label className="field">{tab === 'clubs' ? (pt ? 'Procurar clube' : 'Find a club') : (pt ? 'Procurar país' : 'Find a country')}
        <span className="search"><Icon name="search" size={20} />
          <input className="input" type="search" value={query} onChange={e => setQuery(e.target.value)} autoFocus
            placeholder={tab === 'clubs' ? (pt ? 'Ex.: Benfica' : 'E.g. Benfica') : (pt ? 'Ex.: Portugal' : 'E.g. Portugal')} /></span>
      </label>
      {tab === 'clubs' && q && !exact && <button type="button" className="btn btn--block" onClick={() => { onToggle(key, query.trim()); setAdded(query.trim()); setQuery(''); }}>
        <Icon name="plus" />{pt ? `Seguir "${query.trim()}"` : `Follow "${query.trim()}"`}</button>}
      <div className="pick-list">
        {shown.map(name => {
          const on = followed.includes(name);
          return <Fragment key={name}><button type="button" className="pick" aria-pressed={on} onClick={() => { onToggle(key, name); setAdded(on ? null : name); }}>
            <span>{name}</span>
            <span className="pick__state">{on ? (pt ? '✓ A seguir' : '✓ Following') : (pt ? '+ Seguir' : '+ Follow')}</span>
          </button>
          {on && added === name && <TeamScope team={name} matches={matches} preferences={preferences} onScope={onScope} lang={lang} />}</Fragment>;
        })}
        {!shown.length && <p className="muted">{pt ? 'Nenhum resultado.' : 'No results.'}</p>}
      </div>
      <button type="button" className="btn btn--primary btn--block" onClick={onClose}>{pt ? 'Pronto' : 'Done'}</button>
    </Dialog>
  );
}
