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
  if (lang === 'pt' || !name) return name;
  const lower = name.trim().toLowerCase();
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
