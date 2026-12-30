import { sportLabel, translateCompetition } from './translate.js';

/** One colour per sport, used everywhere a sport is shown, so it is recognised at a glance. */
export const SPORT_COLORS = {
  Futebol: '#1a9a5b',
  Futsal: '#0e8fa3',
  Basquetebol: '#e2620f',
  Andebol: '#2f5fe0',
  Voleibol: '#c99300',
  Hóquei: '#7b47e0',
  'Hóquei em Patins': '#7b47e0',
  'Hóquei no Gelo': '#1f8fd6',
  'Futebol Americano': '#9a6a33',
  'Futebol de Praia': '#d98a2b',
  Rugby: '#6b4fd8',
  Ténis: '#7fa40c',
  Ciclismo: '#d6457f',
  Motores: '#d93b3b',
  Atletismo: '#e07a1f',
  UFC: '#c23b55',
  'E-Sports': '#5b6ee0',
  'Outras modalidades': '#6b7280',
};
export const sportColor = sport => SPORT_COLORS[sport] || '#9aa5b5';

/** Stable competition identity across views and languages. */
export function competitionColor(name = '') {
  const palette = ['#91b7ff', '#f4bd76', '#ca9dff', '#68d8ca', '#f49bbc', '#c6d77d', '#86cdec', '#e9a485'];
  let hash = 0;
  for (const char of name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()) hash = (hash * 31 + char.charCodeAt(0)) | 0;
  return palette[(hash >>> 0) % palette.length];
}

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

const noon = key => { const [y, m, d] = key.split('-').map(Number); return new Date(Date.UTC(y, m - 1, d, 12)); };
const relative = (key, timezone) => {
  if (key === dayKey(new Date().toISOString(), timezone)) return 'today';
  if (key === dayKey(new Date(Date.now() + 86400000).toISOString(), timezone)) return 'tomorrow';
  if (key === dayKey(new Date(Date.now() - 86400000).toISOString(), timezone)) return 'yesterday';
  return null;
};
const WORDS = { pt: { today: 'Hoje', tomorrow: 'Amanhã', yesterday: 'Ontem' }, en: { today: 'Today', tomorrow: 'Tomorrow', yesterday: 'Yesterday' } };

/** "Hoje", "Amanhã", or "quarta, 12 nov". */
export function dayLabel(key, lang, timezone) {
  const rel = relative(key, timezone);
  if (rel) return WORDS[lang === 'pt' ? 'pt' : 'en'][rel];
  return noon(key).toLocaleDateString(lang === 'pt' ? 'pt-PT' : 'en-GB',
    { timeZone: 'UTC', weekday: 'long', day: 'numeric', month: 'short' }).replace('-feira', '').replace('.', '');
}

/** For the day strip: { top: "Hoje" | "qua", bottom: "12" }. */
export function dayParts(key, lang, timezone) {
  const rel = relative(key, timezone);
  const date = noon(key);
  const locale = lang === 'pt' ? 'pt-PT' : 'en-GB';
  return {
    top: rel ? WORDS[lang === 'pt' ? 'pt' : 'en'][rel] : date.toLocaleDateString(locale, { timeZone: 'UTC', weekday: 'short' }).replace('.', ''),
    bottom: date.toLocaleDateString(locale, { timeZone: 'UTC', day: 'numeric', month: 'short' }).replace('.', ''),
  };
}

/** "Futebol feminino, Sub-19, Liga BPI": which team of the club is playing, and in what. */
export function matchDetail(match, lang) {
  const pt = lang === 'pt';
  const women = match.gender === 'Feminino';
  const sport = pt ? `${match.sport} ${women ? 'feminino' : 'masculino'}` : `${women ? "Women's" : "Men's"} ${sportLabel(match.sport, lang).replace(/^[A-Z](?=[a-z])/, c => c.toLowerCase())}`;
  const squad = match.squad && (pt ? match.squad : match.squad.replace(/^Sub-/, 'U'));
  return [sport, squad, match.competition && shortCompetition(translateCompetition(match.competition, lang))].filter(Boolean).join(', ');
}

/** "Andebol - Women´s EHF Euro 2026" → "Women´s EHF Euro 2026": the sport is already shown by colour. */
export function shortCompetition(name = '') {
  return name.replace(/^(Futebol( Americano| de Praia)?|Futsal|Basquetebol|Andebol|Voleibol|Hóquei|Rugby|Football|American Football|Beach Soccer|Basketball|Handball|Volleyball|Hockey)\s+-\s+/i, '');
}
