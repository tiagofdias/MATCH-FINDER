import { withDefaults } from './preferences.js';

export const PREFERENCES_KEY = 'matchfinder_preferences';

/** Keep existing device choices, including individually saved games from older versions. */
export function loadDevicePreferences(storage) {
  let saved;
  let legacyStars;
  try { saved = JSON.parse(storage.getItem(PREFERENCES_KEY) || 'null'); } catch {}
  try { legacyStars = JSON.parse(storage.getItem('starred_matches') || '[]'); } catch {}
  const preferences = withDefaults(saved);
  return withDefaults({
    ...preferences,
    starredMatches: [...preferences.starredMatches, ...(Array.isArray(legacyStars) ? legacyStars : [])],
  });
}
