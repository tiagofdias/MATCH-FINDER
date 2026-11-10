export const SPORT_ICONS = {
  Futebol: '⚽', Futsal: '🥅', Basquetebol: '🏀', Andebol: '🤾', Hóquei: '🏑', 'Hóquei em Patins': '🏑',
  'Hóquei no Gelo': '🏒', 'Futebol Americano': '🏈', Voleibol: '🏐', Rugby: '🏉', 'Futebol de Praia': '🏖️',
  UFC: '🥊', Ténis: '🎾', Ciclismo: '🚴', Atletismo: '🏃', Motores: '🏎️', 'Outras modalidades': '🏅', 'E-Sports': '🎮',
};

const EN = {
  'Hóquei em Patins': 'Roller hockey', Motores: 'Motorsport', 'Outras modalidades': 'Other sports',
  Ténis: 'Tennis', Ciclismo: 'Cycling', Atletismo: 'Athletics',
};

export function sportName(sport, lang, fallback) {
  if (lang !== 'en') return sport;
  return EN[sport] || (fallback ? fallback(sport, lang) : sport);
}

/** Football first, then by how many items each sport has. */
export function orderSports(counts) {
  return Object.keys(counts).sort((a, b) =>
    (b === 'Futebol') - (a === 'Futebol') || counts[b] - counts[a] || a.localeCompare(b, 'pt'));
}

export function dayKey(iso, timezone) {
  return new Date(iso).toLocaleDateString('en-CA', { timeZone: timezone });
}

/** "Hoje", "Amanhã", or "quarta, 12 nov." */
export function dayLabel(key, lang, timezone) {
  const today = dayKey(new Date().toISOString(), timezone);
  const tomorrow = dayKey(new Date(Date.now() + 86400000).toISOString(), timezone);
  const pt = lang === 'pt';
  if (key === today) return pt ? 'Hoje' : 'Today';
  if (key === tomorrow) return pt ? 'Amanhã' : 'Tomorrow';
  const [y, m, d] = key.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1, d, 12)).toLocaleDateString(pt ? 'pt-PT' : 'en-GB',
    { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short' }).replace('-feira', '');
}
