import { useState } from 'react';
import { isNationTeam, nationNames } from '../utils/nations';

const PT = 'pt';

/**
 * "O teu Match Finder": follow clubs and national teams (saved on this device),
 * and optionally sign in (Google or email, via Supabase) to have them on every device.
 */
export default function AccountPanel({ account, matches, open, setOpen, lang = PT }) {
  const pt = lang === PT;
  const [mode, setMode] = useState('signin'); // signin | register | reset
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState('clubs');
  const { user, preferences, ready } = account;

  const names = [...new Set(matches.flatMap(m => [m.home_team, m.away_team]).filter(Boolean))];
  const clubs = [...new Set([...preferences.favoriteTeams, ...names.filter(n => !isNationTeam(n))])].sort((a, b) => a.localeCompare(b, 'pt'));
  const nations = [...new Set([...preferences.favoriteNations, ...nationNames(), ...names.filter(isNationTeam)])].sort((a, b) => a.localeCompare(b, 'pt'));
  const sports = [...new Set([...preferences.hiddenSports, ...matches.map(m => m.sport)])].sort();
  const competitions = [...new Set([...preferences.hiddenCompetitions, ...matches.map(m => m.competition).filter(Boolean)])].sort();
  const key = tab === 'clubs' ? 'favoriteTeams' : 'favoriteNations';
  const list = tab === 'clubs' ? clubs : nations;
  const q = query.trim().toLocaleLowerCase();
  const following = preferences.favoriteTeams.length + preferences.favoriteNations.length;

  async function submit(event) {
    event.preventDefault();
    const f = Object.fromEntries(new FormData(event.currentTarget));
    setBusy(true); setNotice('');
    try {
      if (account.recovering) { await account.updatePassword(f.password); setNotice(pt ? 'Palavra-passe alterada.' : 'Password changed.'); }
      else if (mode === 'register') { await account.register(f.email, f.password, f.name); setNotice(pt ? 'Conta criada. Enviámos-lhe um email: abra-o e toque no link para confirmar.' : 'Account created. Check your email and tap the link to confirm.'); }
      else if (mode === 'reset') { await account.resetPassword(f.email); setNotice(pt ? 'Se existir uma conta com este email, enviámos um link para criar nova palavra-passe.' : 'If an account exists, we sent a link to set a new password.'); }
      else { await account.signIn(f.email, f.password); }
    } catch { /* message shown from account.error */ }
    finally { setBusy(false); }
  }
  const go = next => { setMode(next); setNotice(''); account.setError(''); };

  const teamsWord = pt ? (following === 1 ? 'equipa seguida' : 'equipas seguidas') : (following === 1 ? 'team followed' : 'teams followed');
  const summary = user
    ? `${user.name} · ${following} ${teamsWord}`
    : following
      ? `${following} ${teamsWord}${pt ? ' neste aparelho' : ' on this device'}`
      : (pt ? 'As tuas equipas. Os teus jogos. As tuas notícias.' : 'Your teams. Your games. Your news.');

  return <section className="account-panel">
    <div className="account-panel__bar">
      <div><span className="mf-eyebrow">{pt ? 'O TEU MATCH FINDER' : 'YOUR MATCH FINDER'}</span><p>{summary}</p></div>
      <button className="account-button" disabled={!ready} onClick={() => setOpen(!open)} aria-expanded={open}>
        {pt ? 'Escolher equipas' : 'Choose teams'}</button>
      {account.available && !user && <button className="account-button" disabled={!ready} onClick={() => { setOpen(true); go('signin'); }}>
        {pt ? 'Entrar / Criar conta' : 'Sign in / Create account'}</button>}
    </div>
    {open && <div className="account-panel__body">
      {account.available && !user && !account.recovering && <div className="account-form">
        <h2>{mode === 'register' ? (pt ? 'Criar conta gratuita' : 'Create a free account') : mode === 'reset' ? (pt ? 'Recuperar palavra-passe' : 'Reset password') : (pt ? 'Entrar' : 'Sign in')}</h2>
        <small>{pt ? 'Opcional: com conta, as tuas equipas aparecem em todos os teus aparelhos.' : 'Optional: with an account your teams appear on all your devices.'}</small>
        {mode !== 'reset' && <button type="button" className="account-button account-button--google" disabled={busy} onClick={() => account.signInWithGoogle().catch(() => {})}>
          <GoogleLogo /> {pt ? 'Continuar com Google' : 'Continue with Google'}</button>}
        <form onSubmit={submit} className="account-form">
          {mode === 'register' && <label>{pt ? 'Nome' : 'Name'}<input name="name" required maxLength={80} autoComplete="name" /></label>}
          <label>Email<input type="email" name="email" required maxLength={254} autoComplete="email" /></label>
          {mode !== 'reset' && <label>{pt ? 'Palavra-passe' : 'Password'}<input type="password" name="password" required minLength={8} maxLength={200} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} /></label>}
          <button className="account-button" disabled={busy}>{busy ? (pt ? 'A aguardar…' : 'Please wait…') : mode === 'register' ? (pt ? 'Criar conta' : 'Create account') : mode === 'reset' ? (pt ? 'Enviar link' : 'Send link') : (pt ? 'Entrar' : 'Sign in')}</button>
        </form>
        <div className="account-links">
          {mode !== 'signin' && <button type="button" className="account-button" onClick={() => go('signin')}>{pt ? 'Já tenho conta' : 'I have an account'}</button>}
          {mode !== 'register' && <button type="button" className="account-button" onClick={() => go('register')}>{pt ? 'Ainda não tenho conta' : 'Create an account'}</button>}
          {mode === 'signin' && <button type="button" className="account-button" onClick={() => go('reset')}>{pt ? 'Esqueci-me da palavra-passe' : 'Forgot password'}</button>}
        </div>
      </div>}

      {account.recovering && <form onSubmit={submit} className="account-form">
        <h2>{pt ? 'Nova palavra-passe' : 'New password'}</h2>
        <label>{pt ? 'Palavra-passe' : 'Password'}<input type="password" name="password" required minLength={8} autoComplete="new-password" /></label>
        <button className="account-button" disabled={busy}>{pt ? 'Guardar' : 'Save'}</button>
      </form>}

      <div className="account-options">
        <fieldset><legend>{pt ? 'Equipas favoritas' : 'Favourite teams'}</legend>
          <div className="account-tabs" role="group">
            <button type="button" className={`account-button ${tab === 'clubs' ? 'is-active' : ''}`} aria-pressed={tab === 'clubs'} onClick={() => { setTab('clubs'); setQuery(''); }}>{pt ? 'Clubes' : 'Clubs'}</button>
            <button type="button" className={`account-button ${tab === 'nations' ? 'is-active' : ''}`} aria-pressed={tab === 'nations'} onClick={() => { setTab('nations'); setQuery(''); }}>{pt ? 'Seleções' : 'National teams'}</button>
          </div>
          <input aria-label={pt ? 'Pesquisar' : 'Search'} placeholder={tab === 'clubs' ? (pt ? 'Pesquisar clube…' : 'Search club…') : (pt ? 'Pesquisar país…' : 'Search country…')} maxLength={200} value={query} onChange={e => setQuery(e.target.value)} />
          {tab === 'clubs' && q && !list.some(t => t.toLocaleLowerCase() === q) && <button className="account-button" onClick={() => { account.toggle(key, query.trim()); setQuery(''); }}>{pt ? `Seguir «${query.trim()}»` : `Follow "${query.trim()}"`}</button>}
          <div className="account-options__list">
            {list.filter(t => t.toLocaleLowerCase().includes(q)).map(team => <label key={team}><input type="checkbox" checked={preferences[key].includes(team)} onChange={() => account.toggle(key, team)} />{team}</label>)}
          </div></fieldset>
        <fieldset><legend>{pt ? 'Desportos visíveis' : 'Visible sports'}</legend><div className="account-options__list">{sports.map(sport => <label key={sport}><input type="checkbox" checked={!preferences.hiddenSports.includes(sport)} onChange={() => account.toggle('hiddenSports', sport)} />{sport}</label>)}</div></fieldset>
        <fieldset><legend>{pt ? 'Competições visíveis' : 'Visible competitions'}</legend><div className="account-options__list">{competitions.map(comp => <label key={comp}><input type="checkbox" checked={!preferences.hiddenCompetitions.includes(comp)} onChange={() => account.toggle('hiddenCompetitions', comp)} />{comp}</label>)}</div></fieldset>
      </div>
      <p>{pt ? 'Os Favoritos mostram os jogos das equipas e seleções escolhidas e os jogos marcados com a estrela.' : 'Favourites show games of the chosen teams and national teams, plus starred games.'}
        {' '}{!user && (account.available ? (pt ? 'Sem conta, ficam guardados neste aparelho.' : 'Without an account they are saved on this device.') : (pt ? 'Ficam guardados neste aparelho.' : 'They are saved on this device.'))}</p>
      {user && <button className="account-button" onClick={async () => { try { await account.logout(); } catch {} }}>{pt ? 'Terminar sessão' : 'Sign out'}</button>}
      {notice && <p role="status">{notice}</p>}
      {account.error && <p role="alert">{account.error}</p>}
    </div>}
  </section>;
}

function GoogleLogo() {
  return <svg width="18" height="18" viewBox="0 0 48 48" aria-hidden="true" style={{ verticalAlign: 'middle' }}>
    <path fill="#FFC107" d="M43.6 20.5H42V20H24v8h11.3C33.7 32.7 29.2 36 24 36c-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 12.9 4 4 12.9 4 24s8.9 20 20 20 20-8.9 20-20c0-1.2-.1-2.3-.4-3.5Z" />
    <path fill="#FF3D00" d="m6.3 14.7 6.6 4.8C14.7 15.1 19 12 24 12c3.1 0 5.8 1.2 7.9 3.1l5.7-5.7C34 6.1 29.3 4 24 4 16.3 4 9.7 8.3 6.3 14.7Z" />
    <path fill="#4CAF50" d="M24 44c5.2 0 9.9-2 13.4-5.2l-6.2-5.2A12 12 0 0 1 24 36c-5.2 0-9.6-3.3-11.3-8l-6.5 5C9.5 39.6 16.2 44 24 44Z" />
    <path fill="#1976D2" d="M43.6 20.5H42V20H24v8h11.3a12 12 0 0 1-4.1 5.6l6.2 5.2C37 39.2 44 34 44 24c0-1.2-.1-2.3-.4-3.5Z" />
  </svg>;
}
