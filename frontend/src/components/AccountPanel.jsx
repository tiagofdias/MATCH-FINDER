import { useState } from 'react';

export default function AccountPanel({ account, matches, open, setOpen }) {
  const [register, setRegister] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [query, setQuery] = useState('');
  const { user, preferences, ready } = account;
  const teams = [...new Set([...preferences.favoriteTeams, ...matches.flatMap(m => [m.home_team, m.away_team])])].sort((a,b) => a.localeCompare(b, 'pt'));
  const sports = [...new Set([...preferences.hiddenSports, ...matches.map(m => m.sport)])].sort();
  const competitions = [...new Set([...preferences.hiddenCompetitions, ...matches.map(m => m.competition).filter(Boolean)])].sort();
  function toggle(key, value) {
    const current = preferences[key];
    account.save({ ...preferences, [key]: current.includes(value) ? current.filter(x => x !== value) : [...current, value] });
  }
  async function submit(event) {
    event.preventDefault(); setBusy(true); setError('');
    const fields = Object.fromEntries(new FormData(event.currentTarget));
    try { await account.authenticate(register ? 'register' : 'login', fields); }
    catch (err) { setError(err.message); }
    finally { setBusy(false); }
  }
  return <section className="account-panel">
    <div className="account-panel__bar">
      <div><span className="mf-eyebrow">O TEU MATCH FINDER</span><p>{user ? `${user.demo ? 'DEMO · ' : ''}${user.name} · ${preferences.favoriteTeams.length} equipas favoritas` : 'As tuas equipas. Os teus jogos. As tuas notícias.'}</p></div>
      <button className="account-button" disabled={!ready} onClick={() => setOpen(!open)} aria-expanded={open}>{user ? 'Personalizar' : 'Entrar / Criar conta'}</button>
      {!user && <button className="account-button" disabled={!ready} onClick={() => { account.demo(); setOpen(true); }}>Experimentar demo</button>}
    </div>
    {open && <div className="account-panel__body">
      {!user ? <form onSubmit={submit} className="account-form">
        <h2>{register ? 'Criar conta gratuita' : 'Bem-vindo de volta'}</h2>
        {register && <label>Nome<input name="name" required maxLength={80} autoComplete="name" /></label>}
        <label>Email<input type="email" name="email" required maxLength={254} autoComplete="email" /></label>
        <label>Palavra-passe<input type="password" name="password" required minLength={10} maxLength={200} autoComplete={register ? 'new-password' : 'current-password'} /></label>
        <small>Mínimo de 10 caracteres. As contas necessitam do servidor Match Finder; a demo funciona neste dispositivo.</small>
        <button className="account-button" disabled={busy}>{busy ? 'A aguardar…' : register ? 'Criar conta' : 'Entrar'}</button>
        <button type="button" className="account-button" onClick={() => setRegister(!register)}>{register ? 'Já tenho conta' : 'Ainda não tenho conta'}</button>
      </form> : <>
        {user.demo && <p role="status">Modo demo: podes explorar todas as secções e personalizar o guia. As preferências ficam apenas neste navegador; não é criada uma conta.</p>}
        <div className="account-options">
          <fieldset><legend>Equipas favoritas</legend><input aria-label="Pesquisar equipas" placeholder="Pesquisar equipa…" maxLength={200} value={query} onChange={e => setQuery(e.target.value)} />
            {query.trim() && !teams.some(team => team.toLocaleLowerCase() === query.trim().toLocaleLowerCase()) && <button className="account-button" onClick={() => { toggle('favoriteTeams', query.trim()); setQuery(''); }}>Seguir «{query.trim()}»</button>}
            <div className="account-options__list">
            {teams.filter(t => t.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(team => <label key={team}><input type="checkbox" checked={preferences.favoriteTeams.includes(team)} onChange={() => toggle('favoriteTeams', team)} />{team}</label>)}
          </div></fieldset>
          <fieldset><legend>Desportos visíveis</legend><div className="account-options__list">{sports.map(sport => <label key={sport}><input type="checkbox" checked={!preferences.hiddenSports.includes(sport)} onChange={() => toggle('hiddenSports', sport)} />{sport}</label>)}</div></fieldset>
          <fieldset><legend>Competições visíveis</legend><div className="account-options__list">{competitions.map(comp => <label key={comp}><input type="checkbox" checked={!preferences.hiddenCompetitions.includes(comp)} onChange={() => toggle('hiddenCompetitions', comp)} />{comp}</label>)}</div></fieldset>
        </div>
        <p>Os Favoritos mostram os jogos das equipas selecionadas. As Notícias mostram apenas artigos que mencionam essas equipas. Desportos e competições ocultos não aparecem no guia.</p>
        <button className="account-button" onClick={async () => { try { await account.logout(); } catch (err) { setError(err.message); } }}>Terminar sessão</button>
      </>}
      {(error || account.error) && <p role="alert">{error || account.error}</p>}
    </div>}
  </section>;
}
