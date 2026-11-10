import { useCallback, useEffect, useRef, useState } from 'react';
import { supabase } from '../lib/supabase';
import { emptyPreferences, mergePreferences, withDefaults } from '../utils/preferences';

const LOCAL_KEY = 'matchfinder_preferences';

function loadLocal() {
  try {
    const saved = JSON.parse(localStorage.getItem(LOCAL_KEY) || 'null');
    // Older versions kept starred games in their own key.
    const legacyStars = JSON.parse(localStorage.getItem('starred_matches') || '[]');
    return withDefaults({ ...saved, starredMatches: [...(saved?.starredMatches || []), ...legacyStars] });
  } catch { return withDefaults(emptyPreferences); }
}
function saveLocal(prefs) {
  try { localStorage.setItem(LOCAL_KEY, JSON.stringify(prefs)); } catch {}
}

const friendly = (message = '', lang) => {
  const pt = lang === 'pt';
  if (/invalid login credentials/i.test(message)) return pt ? 'Email ou palavra-passe errados.' : 'Wrong email or password.';
  if (/already registered|already been registered/i.test(message)) return pt ? 'Já existe uma conta com este email. Use "Entrar".' : 'An account with this email already exists. Use "Sign in".';
  if (/email not confirmed/i.test(message)) return pt ? 'Falta confirmar o email: abra a mensagem que lhe enviámos.' : 'Please confirm your email first: open the message we sent you.';
  if (/password should be at least/i.test(message)) return pt ? 'A palavra-passe precisa de pelo menos 8 caracteres.' : 'The password needs at least 8 characters.';
  if (/rate limit|too many/i.test(message)) return pt ? 'Demasiadas tentativas. Espere um minuto e tente outra vez.' : 'Too many attempts. Wait a minute and try again.';
  if (/fetch|network/i.test(message)) return pt ? 'Sem ligação à internet. Tente outra vez.' : 'No internet connection. Please try again.';
  return message || (pt ? 'Algo correu mal. Tente outra vez.' : 'Something went wrong. Please try again.');
};

/**
 * Favourites work for everyone: they live on the device, and sync to the person's
 * account when signed in (Supabase). Signing in merges device and account choices.
 */
export default function useAccount(lang = 'pt') {
  const [user, setUser] = useState(null);
  const [preferences, setPreferences] = useState(loadLocal);
  const [ready, setReady] = useState(!supabase);
  const [error, setError] = useState('');
  const [recovering, setRecovering] = useState(false);
  const prefsRef = useRef(preferences);
  prefsRef.current = preferences;
  const writeQueue = useRef(Promise.resolve());

  const pushRemote = useCallback((userId, prefs) => {
    if (!supabase || !userId) return;
    // Serialize writes so a slow earlier save cannot overwrite a later choice.
    writeQueue.current = writeQueue.current.catch(() => {}).then(async () => {
      const { error: err } = await supabase.from('preferences')
        .upsert({ user_id: userId, data: prefs, updated_at: new Date().toISOString() });
      if (err) setError(lang === 'pt' ? 'Não foi possível guardar na sua conta. As escolhas ficaram neste aparelho.' : 'Could not save to your account. Your choices are kept on this device.');
    });
  }, [lang]);

  const adoptUser = useCallback(async (sessionUser) => {
    setUser(sessionUser ? { id: sessionUser.id, email: sessionUser.email, name: sessionUser.user_metadata?.full_name || sessionUser.user_metadata?.name || sessionUser.email } : null);
    if (!sessionUser || !supabase) return;
    const { data, error: err } = await supabase.from('preferences').select('data').eq('user_id', sessionUser.id).maybeSingle();
    if (err) return;
    const merged = mergePreferences(withDefaults(data?.data), prefsRef.current);
    setPreferences(merged);
    saveLocal(merged);
    pushRemote(sessionUser.id, merged);
  }, [pushRemote]);

  useEffect(() => {
    if (!supabase) return undefined;
    let active = true;
    supabase.auth.getSession().then(({ data }) => {
      if (active) adoptUser(data.session?.user || null).finally(() => active && setReady(true));
    });
    const { data: sub } = supabase.auth.onAuthStateChange((event, session) => {
      // Supabase calls back inside its own lock; defer our database calls out of it.
      if (event === 'SIGNED_IN' || event === 'SIGNED_OUT') setTimeout(() => adoptUser(session?.user || null), 0);
      if (event === 'PASSWORD_RECOVERY') setRecovering(true);
    });
    // Remove "?code=..." left by the sign-in redirect, so it is not bookmarked or shared.
    if (/[?&]code=/.test(window.location.search)) {
      setTimeout(() => history.replaceState(history.state, '', window.location.pathname + window.location.hash), 1500);
    }
    return () => { active = false; sub.subscription.unsubscribe(); };
  }, [adoptUser]);

  const save = useCallback((next) => {
    const prefs = withDefaults(next);
    setPreferences(prefs);
    saveLocal(prefs);
    setError('');
    if (user) pushRemote(user.id, prefs);
  }, [user, pushRemote]);

  const toggle = useCallback((key, value) => {
    const current = prefsRef.current[key];
    save({ ...prefsRef.current, [key]: current.includes(value) ? current.filter(x => x !== value) : [...current, value] });
  }, [save]);

  async function run(fn) {
    setError('');
    try {
      const { data, error: err } = await fn();
      if (err) throw err;
      return data;
    } catch (err) {
      const msg = friendly(err.message, lang);
      setError(msg);
      throw new Error(msg);
    }
  }

  const redirectTo = typeof window !== 'undefined' ? window.location.origin + window.location.pathname : undefined;
  return {
    available: !!supabase,
    ready, user, preferences, error, setError, save, toggle,
    signInWithGoogle: () => run(() => supabase.auth.signInWithOAuth({ provider: 'google', options: { redirectTo } })),
    signIn: (email, password) => run(() => supabase.auth.signInWithPassword({ email, password })),
    register: (email, password, name) => run(() => supabase.auth.signUp({ email, password, options: { data: { full_name: name }, emailRedirectTo: redirectTo } })),
    resetPassword: (email) => run(() => supabase.auth.resetPasswordForEmail(email, { redirectTo })),
    recovering,
    updatePassword: async (password) => { await run(() => supabase.auth.updateUser({ password })); setRecovering(false); },
    // Signing out keeps the favourites on this device.
    logout: () => run(() => supabase.auth.signOut()),
  };
}
