/**
 * Assigns each article one sport. Signals, strongest first:
 *   1. the URL section (/modalidades/tenis/, /noticias/motores/ ...)
 *   2. the feed category
 *   3. sport words in the title or first paragraph
 *   4. the source's own default (only for sources that publish nothing but sport)
 * Anything without a sport signal returns null and is not published.
 */
import { fold } from './clean.js';

export const SPORTS = [
  'Futebol', 'Futsal', 'Basquetebol', 'Andebol', 'Hóquei em Patins', 'Voleibol',
  'Ténis', 'Ciclismo', 'Motores', 'Atletismo', 'Outras modalidades',
];

// Order matters: specific sports before Futebol ("futsal", "futebol de praia").
const KEYWORDS = [
  ['Futsal', ['futsal']],
  ['Basquetebol', ['basquetebol', 'basquete', 'basket', 'basketball', 'nba', 'wnba', 'euroliga', 'euroleague', 'liga betclic de basquetebol']],
  ['Andebol', ['andebol', 'handball', 'ehf']],
  ['Hóquei em Patins', ['hoquei em patins', 'hoquei patins', 'hoquei']],
  ['Voleibol', ['voleibol', 'volei', 'volleyball', 'voleibol de praia']],
  ['Ténis', ['tenis', 'atp', 'wta', 'roland garros', 'wimbledon', 'australian open', 'us open', 'masters 1000', 'taca davis', 'billie jean king']],
  ['Ciclismo', ['ciclismo', 'ciclista', 'volta a portugal', 'tour de france', 'volta a franca', "giro d'italia", 'vuelta', 'pogacar', 'joao almeida']],
  ['Motores', ['formula 1', 'f1', 'motogp', 'moto gp', 'rali', 'rally', 'dakar', 'automobilismo', 'motociclismo', 'grande premio de', 'verstappen', 'hamilton', 'miguel oliveira', 'wrc', 'nascar', 'indycar', 'motores']],
  ['Atletismo', ['atletismo', 'maratona', 'meia-maratona', 'corta-mato', 'pedro pichardo', 'salto em comprimento', 'triplo salto']],
  ['Outras modalidades', ['golfe', 'natacao', 'judo', 'surf', 'rugby', 'padel', 'triatlo', 'ginastica', 'trampolins', 'canoagem', 'esgrima', 'taekwondo', 'karate', 'boxe', 'ufc', 'mma', 'xadrez', 'jogos olimpicos', 'paralimpicos', 'equitacao', 'patinagem', 'skate', 'escalada', 'badminton', 'tenis de mesa', 'futebol de praia', 'snooker', 'dardos', 'e-sports', 'esports']],
  ['Futebol', ['futebol', 'golo', 'golos', 'liga dos campeoes', 'champions league', 'liga europa', 'liga conferencia', 'premier league', 'la liga', 'serie a', 'bundesliga', 'ligue 1', 'taca de portugal', 'taca da liga', 'selecao nacional', 'mundial', 'treinador', 'guarda-redes', 'avancado', 'defesa central', 'mercado de transferencias', 'benfica', 'sporting', 'fc porto', 'sp. braga', 'sc braga', 'vitoria sc']],
];

const PATH_SECTIONS = [
  [/(^|\/)futsal(\/|$)/, 'Futsal'],
  [/(^|\/)(basquetebol|basquete|nba)(\/|$)/, 'Basquetebol'],
  [/(^|\/)andebol(\/|$)/, 'Andebol'],
  [/(^|\/)hoquei(-em-patins|-patins)?(\/|$)/, 'Hóquei em Patins'],
  [/(^|\/)(voleibol|volei)(\/|$)/, 'Voleibol'],
  [/(^|\/)tenis(\/|$)/, 'Ténis'],
  [/(^|\/)ciclismo(\/|$)/, 'Ciclismo'],
  [/(^|\/)(motores|formula-1|f1|motogp|automobilismo|motociclismo|ralis?)(\/|$)/, 'Motores'],
  [/(^|\/)atletismo(\/|$)/, 'Atletismo'],
  [/(^|\/)(futebol[-a-z]*|selecao-nacional|benfica|sporting|fc-porto|liga-portugal|champions|mercado|internacional\/paises)(\/|$)/, 'Futebol'],
];

/** URL sections and feed categories that are never sport. */
const NON_SPORT = /(^|\/)(fora-de-campo|lifestyle|estrelas|sociedade|pais|mundo|politica|economia|cultura|tecnologia|multimedia|videos?|fotogalerias?|galerias?|podcasts?|programas|opiniao|famosos|insolitos|vida|tv-media|noticiario-desporto|transfers\.php)(\/|$)/;
const NON_SPORT_CATEGORY = /^(fora de campo|lifestyle|estrelas.*|sociedade|pais|mundo|politica|economia|cultura|tecnologia|videos?|fotogalerias?|opiniao|famosos|mau tempo|meteorologia|governo|justica|saude.*|ambiente|teatro|cinema|incendios|clima|celebridades|noticiarios desporto|radio observador)$/;

function hasWord(text, word) {
  const escaped = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  return new RegExp(`(?:^|[^a-z0-9])${escaped}(?=$|[^a-z0-9])`).test(text);
}

const OTHER_SPORTS_PATH = /(^|\/)(outras-)?modalidades(\/|$)/;

/** The sport other than football that a text names most often, if any. */
function otherSportIn(text) {
  const t = ` ${fold(text)} `;
  let best = null;
  let most = 0;
  for (const [sport, words] of KEYWORDS) {
    if (sport === 'Futebol') continue;
    const n = words.reduce((sum, w) => sum + t.split(new RegExp(`(?:^|[^a-z0-9])${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}(?=[^a-z0-9])`)).length - 1, 0);
    if (n > most) { best = sport; most = n; }
  }
  return best;
}

function fromText(text) {
  const t = fold(text);
  for (const [sport, words] of KEYWORDS) {
    if (words.some(w => hasWord(t, w))) return sport;
  }
  return null;
}

/** True when the URL section or feed category marks the item as not sport. */
export function isNonSportSection(link = '', category = '', section = '') {
  let path = '';
  try { path = fold(new URL(link).pathname); } catch {}
  return NON_SPORT.test(path) || NON_SPORT_CATEGORY.test(fold(category).trim()) || NON_SPORT_CATEGORY.test(fold(section).trim());
}

/**
 * @param {object} item { link, category, section, title, lead }
 * @param {object} source { sportOnly: boolean }
 * @returns {string|null}
 */
export function classifySport(item, source = {}) {
  if (isNonSportSection(item.link, item.category, item.section)) return null;
  let path = '';
  try { path = fold(new URL(item.link).pathname); } catch {}
  // Title words beat a generic section: an RTP /desporto/ story about futsal is Futsal.
  const byTitle = fromText(item.title || '');
  for (const [pattern, sport] of PATH_SECTIONS) {
    if (pattern.test(path)) return sport === 'Futebol' && byTitle && byTitle !== 'Futebol' ? byTitle : sport;
  }
  // /modalidades/ is every sport except football, so words like "treinador" or "mundial" do not make it football.
  if (OTHER_SPORTS_PATH.test(path)) {
    if (byTitle && byTitle !== 'Futebol') return byTitle;
    return otherSportIn(`${item.lead || ''} ${item.body || ''}`) || 'Outras modalidades';
  }
  const byCategory = fromText(item.category || '') || fromText(item.section || '');
  if (byTitle) return byTitle;
  if (byCategory) return byCategory;
  const byLead = fromText(item.lead || '');
  if (byLead) return byLead;
  // Sport papers also run general news (weather, schools...). Default to football only
  // when the story itself talks football.
  if (source.sportOnly && footballHits(item.body || item.lead || '') >= 2) return 'Futebol';
  return null;
}

const FOOTBALL_WORDS = KEYWORDS.find(([sport]) => sport === 'Futebol')[1]
  .concat(['jogo', 'jogos', 'jogador', 'jogadores', 'equipa', 'clube', 'plantel', 'epoca', 'campeonato', 'liga', 'estadio', 'adeptos', 'marcou', 'vitoria', 'derrota', 'empate', 'transferencia', 'contrato', 'selecionador', 'balneario']);

function footballHits(text) {
  const t = fold(text);
  return FOOTBALL_WORDS.reduce((n, w) => n + (hasWord(t, w) ? 1 : 0), 0);
}
