/**
 * Utility for translating team names and competitions between PT and EN.
 */

const TEAM_TRANSLATIONS = {
  'alemanha': 'Germany',
  'paraguai': 'Paraguay',
  'japão': 'Japan',
  'brasil': 'Brazil',
  'frança': 'France',
  'suécia': 'Sweden',
  'méxico': 'Mexico',
  'a definir': 'TBD',
  'espanha': 'Spain',
  'islândia': 'Iceland',
  'dinamarca': 'Denmark',
  'países baixos': 'Netherlands',
  'marrocos': 'Morocco',
  'costa do marfim': 'Ivory Coast',
  'noruega': 'Norway',
  'croácia': 'Croatia',
  'itália': 'Italy',
  'bósnia-herzegovina': 'Bosnia and Herzegovina',
  'suíça': 'Switzerland',
  'bélgica': 'Belgium',
  'eua': 'USA',
  'egito': 'Egypt',
  'áfrica do sul': 'South Africa',
  'geórgia': 'Georgia',
  'inglaterra': 'England',
  'cabo verde': 'Cape Verde',
  'argentina': 'Argentina',
  'irlanda': 'Ireland',
  'nova zelândia': 'New Zealand',
  'polónia': 'Poland',
  'israel': 'Israel',
  'ucrânia': 'Ukraine',
  'país de gales': 'Wales',
  'escócia': 'Scotland',
  'finlândia': 'Finland',
};

const COMP_REPLACEMENTS = {
  'feminino': 'Women\'s',
  'masculino': 'Men\'s',
  'sub - 19': 'U-19',
  'sub - 17': 'U-17',
  'sub - 22': 'U-22',
  'taça de portugal': 'Portuguese Cup',
};

export function translateTeam(name, lang = 'pt') {
  if (!name) return name;
  const lower = name.trim().toLowerCase();
  
  // Smart mapping for placeholder / unresolved teams
  const isPlaceholder = 
    lower === 'a definir' || 
    lower === 'tbd' || 
    lower === 'confirmar' || 
    lower === 'a confirmar' || 
    lower === 'por definir' || 
    lower === 'a decidir';
    
  if (isPlaceholder) {
    return lang === 'pt' ? 'A definir' : 'TBD';
  }

  if (lang === 'pt') return name;
  return TEAM_TRANSLATIONS[lower] || name;
}

export function translateCompetition(name, lang = 'pt') {
  if (lang === 'pt' || !name) return name;
  const lower = name.trim().toLowerCase();

  if (lower.includes('mundial')) {
    return name.replace(/mundial/i, 'World Cup');
  }
  if (lower.includes('jogo particular')) {
    return 'Friendly Match';
  }
  if (lower.includes('campeonato de elite futebol de praia')) {
    return 'Beach Soccer Elite Championship';
  }
  if (lower.includes('campeonato voleibol da europa')) {
    return name.replace(/campeonato voleibol da europa/i, 'European Volleyball Championship');
  }
  if (lower.includes('liga europeia masculina')) {
    return name.replace(/liga europeia masculina/i, 'Men\'s European League');
  }

  let translated = name;
  for (const [pt, en] of Object.entries(COMP_REPLACEMENTS)) {
    const regex = new RegExp(pt, 'gi');
    translated = translated.replace(regex, en);
  }
  return translated;
}

export function normalizeText(str) {
  if (!str) return '';
  return str
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim();
}

export function matchMatchesQuery(match, query, lang = 'pt') {
  if (!query) return true;
  const qClean = normalizeText(query);
  const tokens = qClean.split(/\s+/).filter(Boolean);
  if (tokens.length === 0) return true;

  const home = normalizeText(translateTeam(match.home_team, lang));
  const away = normalizeText(translateTeam(match.away_team, lang));
  const comp = normalizeText(match.competition 
    ? translateCompetition(match.competition, lang) 
    : (lang === 'pt' ? 'Jogo Particular' : 'Friendly Match'));
  const channels = match.channels.map(ch => normalizeText(ch));

  return tokens.every(token => 
    home.includes(token) || 
    away.includes(token) || 
    comp.includes(token) || 
    channels.some(ch => ch.includes(token))
  );
}
