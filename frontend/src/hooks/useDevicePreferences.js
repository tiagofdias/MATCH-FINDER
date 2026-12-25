import { useCallback, useEffect, useState } from 'react';
import { loadDevicePreferences, PREFERENCES_KEY } from '../utils/devicePreferences';
import { withDefaults, withScope, wholeClub } from '../utils/preferences';

/** Favourites are stored only in this browser/device; no account or remote sync. */
export default function useDevicePreferences() {
  const [preferences, setPreferences] = useState(() => {
    try { return loadDevicePreferences(localStorage); } catch { return withDefaults(null); }
  });
  useEffect(() => {
    try { localStorage.setItem(PREFERENCES_KEY, JSON.stringify(preferences)); } catch {}
  }, [preferences]);
  const toggle = useCallback((key, value) => {
    setPreferences(current => {
      if (!Array.isArray(current[key])) return current;
      if (!current[key].includes(value)) return { ...current, [key]: [...current[key], value] };
      const next = { ...current, [key]: current[key].filter(item => item !== value) };
      return key.startsWith('favorite') ? withScope(next, value, wholeClub) : next; // Following it again starts from everything.
    });
  }, []);
  const setScope = useCallback((team, scope) => setPreferences(current => withScope(current, team, scope)), []);
  return { preferences, toggle, setScope };
}
