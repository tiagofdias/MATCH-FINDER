/**
 * National teams, by their Portuguese names as the guide writes them ("Portugal", "Itália").
 * Built from the browser's own country-name data, so no list has to be maintained.
 */
import { fold } from './preferences';

const CODES = 'AD AE AF AL AM AO AR AT AU AZ BA BE BF BG BH BI BJ BO BR BW BY BZ CA CD CF CG CH CI CL CM CN CO CR CU CV CY CZ DE DK DO DZ EC EE EG ER ES ET FI FJ FO FR GA GB GE GH GI GM GN GQ GR GT GW GY HK HN HR HT HU ID IE IL IN IQ IR IS IT JM JO JP KE KG KH KM KR KW KZ LA LB LI LK LR LS LT LU LV LY MA MC MD ME MG MK ML MM MN MR MT MU MV MW MX MY MZ NA NE NG NI NL NO NP NZ OM PA PE PG PH PK PL PR PS PT PY QA RO RS RU RW SA SC SD SE SG SI SK SL SM SN SO SR SS ST SV SY SZ TD TG TH TJ TM TN TR TT TW TZ UA UG US UY UZ VE VN YE ZA ZM ZW'.split(' ');

// Football-specific names that differ from the official country names.
const EXTRA = ['Inglaterra', 'Escócia', 'País de Gales', 'Irlanda do Norte', 'Kosovo', 'Coreia do Sul', 'Estados Unidos', 'EUA', 'Rep. Checa', 'Chéquia', 'República da Irlanda', 'Costa do Marfim', 'Cabo Verde'];

let cache = null;
export function nationNames() {
  if (cache) return cache;
  let names = [];
  try {
    const pt = new Intl.DisplayNames(['pt-PT'], { type: 'region' });
    names = CODES.map(code => pt.of(code)).filter(Boolean);
  } catch {}
  cache = [...new Set([...names, ...EXTRA])].sort((a, b) => a.localeCompare(b, 'pt'));
  return cache;
}

let foldedCache = null;
/** "Portugal" and "Portugal Sub-19" are national teams; "Sporting" is not. */
export function isNationTeam(name = '') {
  foldedCache ||= new Set(nationNames().map(fold));
  const base = fold(name).replace(/\b(sub|u)\s?\d{2}\b/g, '').replace(/\b(b|feminino|feminina|masculino)\b/g, '').trim();
  return foldedCache.has(base);
}
