import { useCallback, useEffect, useState } from 'react';
import { loadDevicePreferences, PREFERENCES_KEY } from '../utils/devicePreferences';
import { withDefaults } from '../utils/preferences';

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
      return { ...current, [key]: current[key].includes(value) ? current[key].filter(item => item !== value) : [...current[key], value] };
    });
  }, []);
  return { preferences, toggle };
}
