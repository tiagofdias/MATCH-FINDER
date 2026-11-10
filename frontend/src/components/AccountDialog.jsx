import { useState } from 'react';
import Dialog from './Dialog';
import Icon, { GoogleLogo } from './Icon';

/** Sign in (Google or email), create an account, reset the password, or sign out. */
export default function AccountDialog({ open, onClose, account, lang }) {
  const pt = lang === 'pt';
  const [mode, setMode] = useState('signin'); // signin | register | reset
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState('');
  const { user, error } = account;

  const close = () => { setDone(''); account.setError(''); setMode('signin'); onClose(); };
  const go = next => { setDone(''); account.setError(''); setMode(next); };

  async function submit(e) {
    e.preventDefault();
    const form = Object.fromEntries(new FormData(e.currentTarget));
    setBusy(true); setDone('');
    try {
      if (account.recovering) { await account.updatePassword(form.password); setDone(pt ? 'Palavra-passe alterada. Já pode usar a nova.' : 'Password changed. You can use the new one now.'); }
      else if (mode === 'register') { await account.register(form.email, form.password, form.name); setDone(pt ? 'Conta criada. Enviámos-lhe um email: abra-o e toque no link para confirmar.' : 'Account created. We sent you an email: open it and tap the link to confirm.'); }
      else if (mode === 'reset') { await account.resetPassword(form.email); setDone(pt ? 'Se existir uma conta com este email, enviámos um link para criar uma nova palavra-passe.' : 'If an account exists for this email, we sent a link to create a new password.'); }
      else { await account.signIn(form.email, form.password); close(); }
    } catch { /* message shown from account.error */ }
    finally { setBusy(false); }
  }

  const title = !account.available ? (pt ? 'As suas escolhas' : 'Your choices')
    : user ? (pt ? 'A minha conta' : 'My account')
    : mode === 'register' ? (pt ? 'Criar conta grátis' : 'Create a free account')
    : mode === 'reset' ? (pt ? 'Recuperar palavra-passe' : 'Reset password')
    : (pt ? 'Entrar na conta' : 'Sign in');

  return (
    <Dialog open={open} onClose={close} title={account.recovering ? (pt ? 'Nova palavra-passe' : 'New password') : title} closeLabel={pt ? 'Fechar' : 'Close'}>
      {!account.available && <p>{pt
        ? 'As suas equipas e jogos seguidos ficam guardados neste aparelho. As contas ainda não estão ativas neste site.'
        : 'Your teams and followed games are saved on this device. Accounts are not active on this site yet.'}</p>}

      {account.available && account.recovering && <form onSubmit={submit} className="dialog__body" style={{ padding: 0 }}>
        <label className="field">{pt ? 'Nova palavra-passe' : 'New password'}
          <input name="password" type="password" required minLength={8} autoComplete="new-password" />
          <small>{pt ? 'Pelo menos 8 caracteres.' : 'At least 8 characters.'}</small></label>
        <button className="btn btn--primary btn--block" disabled={busy}>{busy ? (pt ? 'A guardar…' : 'Saving…') : (pt ? 'Guardar nova palavra-passe' : 'Save new password')}</button>
      </form>}

      {account.available && !account.recovering && user && <>
        <p>{pt ? 'Tem sessão iniciada como' : 'Signed in as'} <strong>{user.name}</strong>{user.name !== user.email && <> ({user.email})</>}.</p>
        <p className="muted">{pt ? 'As suas equipas e jogos seguidos ficam guardados na conta e aparecem em qualquer telemóvel ou computador onde entrar.' : 'Your teams and followed games are saved to your account and appear on any phone or computer where you sign in.'}</p>
        <button type="button" className="btn btn--block" disabled={busy} onClick={async () => { setBusy(true); try { await account.logout(); close(); } catch {} finally { setBusy(false); } }}>
          {pt ? 'Terminar sessão' : 'Sign out'}</button>
      </>}

      {account.available && !account.recovering && !user && <>
        <p className="muted">{pt ? 'Com uma conta, as suas equipas aparecem em todos os seus aparelhos. É grátis.' : 'With an account, your teams appear on all your devices. It is free.'}</p>
        {mode !== 'reset' && <>
          <button type="button" className="btn btn--block google-btn" disabled={busy} onClick={() => account.signInWithGoogle().catch(() => {})}>
            <GoogleLogo />{pt ? 'Continuar com Google' : 'Continue with Google'}</button>
          <p className="divider">{pt ? 'ou com email' : 'or with email'}</p>
        </>}
        <form onSubmit={submit} className="dialog__body" style={{ padding: 0 }}>
          {mode === 'register' && <label className="field">{pt ? 'Nome' : 'Name'}<input name="name" required maxLength={80} autoComplete="name" /></label>}
          <label className="field">Email<input name="email" type="email" required maxLength={254} autoComplete="email" inputMode="email" /></label>
          {mode !== 'reset' && <label className="field">{pt ? 'Palavra-passe' : 'Password'}
            <input name="password" type="password" required minLength={8} maxLength={200} autoComplete={mode === 'register' ? 'new-password' : 'current-password'} />
            {mode === 'register' && <small>{pt ? 'Pelo menos 8 caracteres.' : 'At least 8 characters.'}</small>}</label>}
          <button className="btn btn--primary btn--block" disabled={busy}>
            {busy ? (pt ? 'Um momento…' : 'One moment…')
              : mode === 'register' ? (pt ? 'Criar conta' : 'Create account')
              : mode === 'reset' ? (pt ? 'Enviar link por email' : 'Send link by email')
              : (pt ? 'Entrar' : 'Sign in')}</button>
        </form>
        <div className="choices">
          {mode !== 'signin' && <button type="button" className="btn btn--small" onClick={() => go('signin')}><Icon name="back" size={18} />{pt ? 'Já tenho conta' : 'I have an account'}</button>}
          {mode !== 'register' && <button type="button" className="btn btn--small" onClick={() => go('register')}><Icon name="plus" size={18} />{pt ? 'Criar conta nova' : 'Create a new account'}</button>}
          {mode === 'signin' && <button type="button" className="btn btn--small btn--ghost" onClick={() => go('reset')}>{pt ? 'Esqueci-me da palavra-passe' : 'I forgot my password'}</button>}
        </div>
      </>}

      {done && <p className="message" role="status">{done}</p>}
      {error && <p className="message message--error" role="alert">{error}</p>}
    </Dialog>
  );
}
