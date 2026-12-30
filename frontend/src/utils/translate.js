/**
 * Translation between PT and EN.
 *
 * Design goals (future-proof, works across the whole site):
 *  - Nations are translated via a comprehensive country dictionary keyed by
 *    ACCENT-NORMALISED names, so it keeps working regardless of casing/accents.
 *  - Club names (and anything unknown) are returned unchanged — never mangled.
 *  - Competitions are translated with generic, word-boundary vocabulary rules,
 *    so new competitions using the same Portuguese terms translate automatically.
 */

/** Lowercase + strip accents/diacritics for robust matching. */
export function normalizeText(str) {
  if (!str) return '';
  return str
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .trim();
}

/* Country names PT -> EN, keyed by normalizeText() of the Portuguese name. */
export const COUNTRIES = {
  afeganistao: 'Afghanistan',
  'africa do sul': 'South Africa',
  albania: 'Albania',
  alemanha: 'Germany',
  andorra: 'Andorra',
  angola: 'Angola',
  'antigua e barbuda': 'Antigua and Barbuda',
  'arabia saudita': 'Saudi Arabia',
  argelia: 'Algeria',
  argentina: 'Argentina',
  armenia: 'Armenia',
  australia: 'Australia',
  austria: 'Austria',
  azerbaijao: 'Azerbaijan',
  bahamas: 'Bahamas',
  bahrein: 'Bahrain',
  bangladesh: 'Bangladesh',
  barbados: 'Barbados',
  belgica: 'Belgium',
  belize: 'Belize',
  benin: 'Benin',
  bermudas: 'Bermuda',
  bielorrussia: 'Belarus',
  bolivia: 'Bolivia',
  'bosnia-herzegovina': 'Bosnia and Herzegovina',
  'bosnia e herzegovina': 'Bosnia and Herzegovina',
  botswana: 'Botswana',
  brasil: 'Brazil',
  bulgaria: 'Bulgaria',
  'burkina faso': 'Burkina Faso',
  burundi: 'Burundi',
  butao: 'Bhutan',
  'cabo verde': 'Cape Verde',
  camaroes: 'Cameroon',
  camboja: 'Cambodia',
  canada: 'Canada',
  cazaquistao: 'Kazakhstan',
  chade: 'Chad',
  chile: 'Chile',
  china: 'China',
  chipre: 'Cyprus',
  colombia: 'Colombia',
  comores: 'Comoros',
  congo: 'Congo',
  'coreia do norte': 'North Korea',
  'coreia do sul': 'South Korea',
  'costa do marfim': 'Ivory Coast',
  'costa rica': 'Costa Rica',
  croacia: 'Croatia',
  cuba: 'Cuba',
  curacao: 'Curaçao',
  dinamarca: 'Denmark',
  dominica: 'Dominica',
  egito: 'Egypt',
  'el salvador': 'El Salvador',
  'emirados arabes unidos': 'United Arab Emirates',
  equador: 'Ecuador',
  eritreia: 'Eritrea',
  eslovaquia: 'Slovakia',
  eslovenia: 'Slovenia',
  espanha: 'Spain',
  'estados unidos': 'United States',
  'estados unidos da america': 'United States',
  eua: 'USA',
  estonia: 'Estonia',
  essuatini: 'Eswatini',
  etiopia: 'Ethiopia',
  fiji: 'Fiji',
  filipinas: 'Philippines',
  finlandia: 'Finland',
  franca: 'France',
  gabao: 'Gabon',
  gambia: 'Gambia',
  gana: 'Ghana',
  georgia: 'Georgia',
  gibraltar: 'Gibraltar',
  granada: 'Grenada',
  grecia: 'Greece',
  guatemala: 'Guatemala',
  guiana: 'Guyana',
  guine: 'Guinea',
  'guine equatorial': 'Equatorial Guinea',
  'guine-bissau': 'Guinea-Bissau',
  haiti: 'Haiti',
  holanda: 'Netherlands',
  honduras: 'Honduras',
  hungria: 'Hungary',
  iemen: 'Yemen',
  'ilhas faroe': 'Faroe Islands',
  india: 'India',
  indonesia: 'Indonesia',
  inglaterra: 'England',
  ira: 'Iran',
  irao: 'Iran',
  iraque: 'Iraq',
  irlanda: 'Ireland',
  'irlanda do norte': 'Northern Ireland',
  islandia: 'Iceland',
  israel: 'Israel',
  italia: 'Italy',
  jamaica: 'Jamaica',
  japao: 'Japan',
  jordania: 'Jordan',
  kosovo: 'Kosovo',
  kuwait: 'Kuwait',
  laos: 'Laos',
  lesoto: 'Lesotho',
  letonia: 'Latvia',
  libano: 'Lebanon',
  liberia: 'Liberia',
  libia: 'Libya',
  liechtenstein: 'Liechtenstein',
  lituania: 'Lithuania',
  luxemburgo: 'Luxembourg',
  macau: 'Macau',
  macedonia: 'North Macedonia',
  'macedonia do norte': 'North Macedonia',
  madagascar: 'Madagascar',
  malasia: 'Malaysia',
  malawi: 'Malawi',
  maldivas: 'Maldives',
  mali: 'Mali',
  malta: 'Malta',
  marrocos: 'Morocco',
  mauritania: 'Mauritania',
  mauricia: 'Mauritius',
  mexico: 'Mexico',
  mocambique: 'Mozambique',
  moldavia: 'Moldova',
  moldova: 'Moldova',
  mongolia: 'Mongolia',
  montenegro: 'Montenegro',
  namibia: 'Namibia',
  nepal: 'Nepal',
  nicaragua: 'Nicaragua',
  niger: 'Niger',
  nigeria: 'Nigeria',
  noruega: 'Norway',
  'nova zelandia': 'New Zealand',
  oma: 'Oman',
  'paises baixos': 'Netherlands',
  panama: 'Panama',
  'papua-nova guine': 'Papua New Guinea',
  paquistao: 'Pakistan',
  paraguai: 'Paraguay',
  'pais de gales': 'Wales',
  gales: 'Wales',
  peru: 'Peru',
  polonia: 'Poland',
  'porto rico': 'Puerto Rico',
  portugal: 'Portugal',
  qatar: 'Qatar',
  quenia: 'Kenya',
  quirguistao: 'Kyrgyzstan',
  'reino unido': 'United Kingdom',
  'republica checa': 'Czech Republic',
  chequia: 'Czechia',
  'republica dominicana': 'Dominican Republic',
  'republica centro-africana': 'Central African Republic',
  romenia: 'Romania',
  ruanda: 'Rwanda',
  russia: 'Russia',
  'santa lucia': 'Saint Lucia',
  'sao tome e principe': 'São Tomé and Príncipe',
  senegal: 'Senegal',
  'serra leoa': 'Sierra Leone',
  servia: 'Serbia',
  singapura: 'Singapore',
  siria: 'Syria',
  somalia: 'Somalia',
  'sri lanka': 'Sri Lanka',
  suazilandia: 'Eswatini',
  sudao: 'Sudan',
  'sudao do sul': 'South Sudan',
  suecia: 'Sweden',
  suica: 'Switzerland',
  suriname: 'Suriname',
  tailandia: 'Thailand',
  taiwan: 'Taiwan',
  tanzania: 'Tanzania',
  'timor-leste': 'Timor-Leste',
  togo: 'Togo',
  tonga: 'Tonga',
  'trinidad e tobago': 'Trinidad and Tobago',
  tunisia: 'Tunisia',
  turquia: 'Turkey',
  turquemenistao: 'Turkmenistan',
  ucrania: 'Ukraine',
  uganda: 'Uganda',
  uruguai: 'Uruguay',
  uzbequistao: 'Uzbekistan',
  venezuela: 'Venezuela',
  vietna: 'Vietnam',
  vietname: 'Vietnam',
  zambia: 'Zambia',
  zimbabue: 'Zimbabwe',
  escocia: 'Scotland',
};

const COMP_COUNTRY_MAP = {
  "liga portugal": "Portugal",
  "liga portugal 2": "Portugal",
  "taca de portugal": "Portugal",
  "taca da liga": "Portugal",
  "supertaca": "Portugal",
  "liga portugal legends": "Portugal",
  "trofeu cinco violinos": "Portugal",
  "trofeu do algarve": "Portugal",
  "campeonato de elite de futebol de praia": "Portugal",
  "campeonato de elite de futebol de praia feminino": "Portugal",
  "campeonato argentino": "Argentina",
  "supercopa argentina": "Argentina",
  "taca da argentina": "Argentina",
  "campeonato brasileiro": "Brasil",
  "scottish premiership": "Escócia",
  "grande premio da irlanda": "Irlanda",
  "malaga p1": "Espanha",
  "uefa champions league": "Europa",
  "uefa europa league": "Europa",
  "uefa conference league": "Europa",
  "uefa nations league": "Europa",
  "liga europeia de voleibol": "Europa",
  "campeonato do mundo fifa": "Internacional",
  "copa sul-americana": "Internacional",
  "jogo particular": "Internacional",
  "ebsl futebol de praia feminino": "Internacional",
  "nations championship": "Internacional",
  "world rugby u20 trophy": "Internacional",
  "voleibol de praia": "Internacional",
  "como cup": "Internacional"
};

const COUNTRY_FLAGS = {
  portugal: "🇵🇹",
  espanha: "🇪🇸",
  argentina: "🇦🇷",
  brasil: "🇧🇷",
  escocia: "🏴󠁧󠁢󠁳󠁣󠁴󠁿",
  irlanda: "🇮🇪",
  europa: "🇪🇺",
  internacional: "🌍",
  inglaterra: "🏴󠁧󠁢󠁥󠁮󠁧󠁿",
  italia: "🇮🇹",
  alemanha: "🇩🇪",
  franca: "🇫🇷",
  "arabia saudita": "🇸🇦",
  outros: "🏆"
};

export function getCompetitionCountry(name) {
  if (!name) return "Internacional";
  const norm = normalizeText(name);
  if (COMP_COUNTRY_MAP[norm]) {
    return COMP_COUNTRY_MAP[norm];
  }
  if (norm.includes("portugal") || norm.includes("portugues") || norm.includes("portuguesa")) {
    return "Portugal";
  }
  if (norm.includes("argentin")) {
    return "Argentina";
  }
  if (norm.includes("brasil") || norm.includes("brasileir")) {
    return "Brasil";
  }
  if (norm.includes("espanh") || norm.includes("la liga")) {
    return "Espanha";
  }
  if (norm.includes("inglaterr") || norm.includes("premier league")) {
    return "Inglaterra";
  }
  if (norm.includes("ital") || norm.includes("serie a")) {
    return "Itália";
  }
  if (norm.includes("alemanha") || norm.includes("bundesliga")) {
    return "Alemanha";
  }
  if (norm.includes("franc") || norm.includes("ligue 1")) {
    return "França";
  }
  if (norm.includes("escocia") || norm.includes("scottish")) {
    return "Escócia";
  }
  if (norm.includes("irlanda") || norm.includes("irish")) {
    return "Irlanda";
  }
  if (norm.includes("uefa") || norm.includes("champions league") || norm.includes("europa")) {
    return "Europa";
  }
  if (norm.includes("mundo") || norm.includes("mundial") || norm.includes("fifa") || norm.includes("particular") || norm.includes("friendly") || norm.includes("amigavel")) {
    return "Internacional";
  }
  return "Internacional";
}

export function translateCountry(country, lang = "pt") {
  if (!country) return "";
  if (lang === "pt") return country;
  if (country === "Europa") return "Europe";
  if (country === "Internacional") return "International";
  if (country === "Outros") return "Others";
  const norm = normalizeText(country);
  return COUNTRIES[norm] || country;
}

export function getCountryFlag(country) {
  if (!country) return "🌍";
  const norm = normalizeText(country);
  return COUNTRY_FLAGS[norm] || "🌍";
}



const PLACEHOLDERS = new Set([
  'a definir',
  'tbd',
  'confirmar',
  'a confirmar',
  'por definir',
  'a decidir',
]);

/**
 * Translate a team name.
 * Nations -> English; placeholders -> TBD; clubs / unknown -> unchanged.
 */
export function translateTeam(name, lang = 'pt') {
  if (!name) return name;
  const norm = normalizeText(name);

  if (PLACEHOLDERS.has(norm)) {
    return lang === 'pt' ? 'A definir' : 'TBD';
  }
  if (lang === 'pt') return name;
  return COUNTRIES[norm] || name;
}

const SPORT_EN = {
  Futebol: 'Football',
  'Futebol de Praia': 'Beach Soccer',
  Futsal: 'Futsal',
  Basquetebol: 'Basketball',
  Andebol: 'Handball',
  Voleibol: 'Volleyball',
  Hóquei: 'Hockey',
  'Hóquei em Patins': 'Roller Hockey',
  'Hóquei no Gelo': 'Ice Hockey',
  'Futebol Americano': 'American Football',
  Rugby: 'Rugby',
  Râguebi: 'Rugby',
  UFC: 'UFC',
  'E-Sports': 'Esports',
};

/** Localised sport name for navigation labels. */
export function sportLabel(sport, lang = 'pt') {
  if (!sport) return sport;
  if (lang !== 'en') return sport;
  return SPORT_EN[sport] || sport;
}

/** Localised gender label. */
export function genderLabel(gender, lang = 'pt') {
  if (gender === 'Masculino') return lang === 'pt' ? 'Masculino' : 'Men';
  if (gender === 'Feminino') return lang === 'pt' ? 'Feminino' : 'Women';
  return gender || '';
}

/*
 * Competition vocabulary PT -> EN. Ordered: longest / most specific phrases
 * first, generic words last. Applied with Unicode-aware word boundaries.
 */
export const COMP_RULES = [
  ['campeonato de elite futebol de praia', 'Beach Soccer Elite Championship'],
  ['campeonato voleibol da europa', 'European Volleyball Championship'],
  ['liga europeia masculina', 'European League'],
  ['liga europeia feminina', 'European League'],
  ['liga das nacoes', 'Nations League'],
  ['liga dos campeoes', 'Champions League'],
  ['liga europa', 'Europa League'],
  ['taca de portugal', 'Portuguese Cup'],
  ['taca da liga', 'League Cup'],
  ['campeonato do mundo', 'World Cup'],
  ['copa do mundo', 'World Cup'],
  ['campeonato da europa', 'European Championship'],
  ['campeonato europeu', 'European Championship'],
  ['futebol de praia', 'Beach Soccer'],
  ['fase de grupos', 'Group Stage'],
  ['jogo particular', 'Friendly'],
  ['da europa', 'European'],
  ['mundial', 'World Cup'],
  ['supertaca', 'Super Cup'],
  ['taca', 'Cup'],
  ['campeonato', 'Championship'],
  ['torneio', 'Tournament'],
  ['selecoes', 'National Teams'],
  ['selecao', 'National Team'],
  ['seniores', 'Senior'],
  ['juniores', 'Junior'],
  ['juvenis', 'Youth'],
  ['apuramento', 'Qualifying'],
  ['qualificacao', 'Qualifying'],
  ['eliminatoria', 'Playoff'],
  ['amigaveis', 'Friendlies'],
  ['amigavel', 'Friendly'],
  ['particular', 'Friendly'],
  ['feminino', "Women's"],
  ['feminina', "Women's"],
  ['masculino', "Men's"],
  ['masculina', "Men's"],
  ['europeu', 'European'],
  ['europeia', 'European'],
  ['futsal', 'Futsal'],
  ['andebol', 'Handball'],
  ['voleibol', 'Volleyball'],
  ['basquetebol', 'Basketball'],
  ['hoquei em patins', 'Roller Hockey'],
  ['hoquei no gelo', 'Ice Hockey'],
  ['hoquei', 'Hockey'],
  ['raguebi', 'Rugby'],
  ['futebol', 'Football'],
  ['praia', 'Beach'],
  // Other leagues keep their own name: "Liga Portugal", "Liga ACB".
  ['liga escocesa', 'Scottish League'],
  ['camp. nacional', 'National Championship'],
];

/**
 * Replace a whole word/phrase, matching accents & case, without mangling
 * substrings. Boundaries are any non-letter (Unicode-aware) or string ends.
 * `ptNormalised` is the accent-free lowercase key; we match the accented text
 * by comparing normalised forms via a tolerant character pattern.
 */
function replaceTerm(input, ptNormalised, en) {
  // Build a pattern that tolerates accents by matching the base letters and
  // allowing any following combining marks. Spaces match one-or-more spaces.
  const pattern = ptNormalised
    .split('')
    .map((ch) => {
      if (ch === ' ') return '\\s+';
      if (/[a-z]/.test(ch)) return `${ch}[\\u0300-\\u036f]*`;
      return ch.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    })
    .join('');
  const re = new RegExp(`(^|[^\\p{L}])(${pattern})(?=[^\\p{L}]|$)`, 'giu');
  return input.replace(re, (_m, pre) => pre + en);
}

let competitionTranslations = {};

export function setCompetitionTranslations(translations) {
  competitionTranslations = translations || {};
}

/**
 * Translate a competition name generically.
 * Any Portuguese vocabulary in COMP_RULES is translated; the rest (proper
 * nouns, sponsors, years, already-English words) is kept as-is.
 */
export function translateCompetition(name, lang = 'pt') {
  if (lang === 'pt' || !name) return name;

  if (competitionTranslations[name]) {
    return competitionTranslations[name];
  }

  // Decompose accents (NFD) so the accent-tolerant rules match precomposed
  // characters (e.g. "ç", "õ"); recompose (NFC) at the end.
  let out = name.normalize('NFD').replace(/\bsub\s*-?\s*(\d{1,2})\b/gi, 'U-$1');
  for (const [pt, en] of COMP_RULES) {
    out = replaceTerm(out, pt, en);
  }

  // Move gender qualifier to the front for natural English ("Women's World Cup").
  let gender = '';
  if (/women'?s/i.test(out)) {
    gender = "Women's ";
    out = out.replace(/women'?s/gi, '');
  } else if (/\bmen'?s\b/i.test(out)) {
    gender = "Men's ";
    out = out.replace(/\bmen'?s\b/gi, '');
  }

  return (gender + out)
    .normalize('NFC')
    .replace(/\s{2,}/g, ' ')
    .replace(/\s+-\s+/g, ' - ')
    .trim();
}

/** Whether a match matches a free-text query (accent/lang tolerant). */
export function matchMatchesQuery(match, query, lang = 'pt') {
  if (!query) return true;
  const qClean = normalizeText(query);
  const tokens = qClean.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  const home = normalizeText(translateTeam(match.home_team, lang));
  const homeRaw = normalizeText(match.home_team);
  const away = normalizeText(translateTeam(match.away_team, lang));
  const awayRaw = normalizeText(match.away_team);
  const comp = normalizeText(
    match.competition
      ? translateCompetition(match.competition, lang)
      : lang === 'pt'
      ? 'Jogo Particular'
      : 'Friendly Match'
  );
  const compRaw = normalizeText(match.competition || '');
  const channels = match.channels.map((ch) => normalizeText(ch));

  return tokens.every(
    (token) =>
      home.includes(token) ||
      homeRaw.includes(token) ||
      away.includes(token) ||
      awayRaw.includes(token) ||
      comp.includes(token) ||
      compRaw.includes(token) ||
      channels.some((ch) => ch.includes(token))
  );
}
