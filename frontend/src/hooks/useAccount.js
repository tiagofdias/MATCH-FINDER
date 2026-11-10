import { useEffect, useRef, useState } from 'react';
import { emptyPreferences } from '../utils/preferences';

async function api(path, method = 'GET', body) {
  const response = await fetch(`/api/account/${path}`, {
    signal: AbortSignal.timeout(8000),
    method, credentials: 'include', headers: { 'Content-Type': 'application/json' },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new Error(typeof data.detail === 'string' ? data.detail : 'Serviço de contas indisponível. Pode experimentar o modo demo.');
  return data;
}
export default function useAccount() {
  const [user, setUser] = useState(null);
  const [preferences, setPreferences] = useState(emptyPreferences);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const queue = useRef(Promise.resolve());
  const generation = useRef(0);
  useEffect(() => {
    let active = true;
    api('me').then(data => {
      if (active) { setUser(data.user); setPreferences({ ...emptyPreferences, ...data.preferences }); }
    }).catch(() => {}).finally(() => { if (active) setReady(true); });
    return () => { active = false; };
  }, []);
  async function authenticate(action, credentials) {
    setError('');
    const data = await api(action, 'POST', credentials);
    generation.current++;
    setUser(data.user); setPreferences({ ...emptyPreferences, ...data.preferences });
  }
  function demo() {
    generation.current++;
    let saved;
    try { saved = JSON.parse(localStorage.getItem('matchfinder_demo_preferences')); } catch {}
    setUser({ name: 'Explorador', demo: true });
    setPreferences({ ...emptyPreferences, favoriteTeams: ['Benfica', 'Sporting', 'FC Porto'], ...saved });
    setError('');
  }
  async function logout() {
    await queue.current;
    if (!user?.demo) await api('session', 'DELETE');
    generation.current++; setUser(null); setPreferences(emptyPreferences); setError('');
  }
  function save(next) {
    setPreferences(next); setError('');
    if (user?.demo) {
      localStorage.setItem('matchfinder_demo_preferences', JSON.stringify(next));
    } else if (user) {
      const version = generation.current;
      // Serialize edits so a slow earlier response cannot overwrite later choices.
      queue.current = queue.current.catch(() => {}).then(() => {
        if (version !== generation.current) return;
        return api('preferences', 'PUT', next);
      }).catch(err => { if (version === generation.current) setError(`${err.message} As alterações ainda não foram guardadas. Volte a tentar.`); });
    }
  }
  return { user, preferences, ready, error, authenticate, demo, logout, save };
}
