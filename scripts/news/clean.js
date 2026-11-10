/**
 * Text helpers shared by the news pipeline: entity decoding, accent folding,
 * betting/sponsor detection, paywall detection and paragraph noise rules.
 */

export function fold(text = '') {
  return String(text).normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function decodeEntities(str = '') {
  let text = String(str);
  for (let pass = 0; pass < 3; pass++) {
    text = text
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1')
      .replace(/&#0*39;|&#x27;|&apos;/gi, "'")
      .replace(/&#0*34;|&#x22;|&quot;/gi, '"')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&ndash;/gi, '–')
      .replace(/&mdash;/gi, '—')
      .replace(/&euro;/gi, '€')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&#(\d+);/g, (_, dec) => String.fromCodePoint(Number(dec)))
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCodePoint(parseInt(hex, 16)))
      .replace(/&amp;/gi, '&');
  }
  return text;
}

export function stripTags(html = '') {
  return decodeEntities(String(html).replace(/<script[\s\S]*?<\/script>|<style[\s\S]*?<\/style>/gi, ''))
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

/**
 * League names carry betting sponsors ("Liga Portugal Betclic", "Liga Placard").
 * They are not adverts by themselves, so the sponsor word is removed from the
 * name instead of discarding every Portuguese football story.
 */
// "Liga Portugal Betclic", "I Liga Betclic", "Liga Betclic de basquetebol", "Liga 3 Placard",
// "Liga Solverde.pt Feminina": drop only the sponsor word, keep the competition.
const SPONSOR_WORD = '(?:Betclic|bwin|Placard|Solverde(?:\\.pt)?|Betano|Meu Super|ESC Online)';
const SPONSORED_NAME = new RegExp(`\\b((?:I{1,2}\\s+|[123]\\.?ª?\\s+)?(?:Liga|Taça|Supertaça)(?:\\s+(?:Portugal|3|2|de|da|do|Revelação|Feminina))*)\\s+${SPONSOR_WORD}\\b`, 'gi');

export function neutralizeSponsors(text = '') {
  return String(text).replace(SPONSORED_NAME, '$1');
}

// Promotion, not journalism: bookmaker/casino brands, casino games, odds and bonus codes.
// The bare word "aposta(s)" is not here: "o treinador aposta em X" is ordinary football
// language, and reports on illegal-betting cases are news, not adverts.
const BETTING = [
  'betano', 'solverde', 'betclic', 'bwin', 'placard', 'estoril sol', 'esc online', 'luckia',
  'leovegas', 'pokerstars', 'casino', 'casinos', 'casino online', 'casa de apostas', 'casas de apostas',
  'site de apostas', 'sites de apostas', 'aposte', 'aposta ja', 'prognostico', 'prognosticos', 'odd', 'odds',
  'bookmaker', 'bookmakers', 'bet365', 'betfair', '1xbet', 'freebet', 'freebets', 'free bet',
  'bonus de boas-vindas', 'bonus de registo', 'slots', 'slot machine', 'roleta', 'blackjack', 'poker',
  'jackpot', 'codigo promocional', 'cupao', 'publieditorial', 'conteudo patrocinado', 'patrocinado por',
  'em parceria com', 'brand story',
];
const BETTING_RE = new RegExp(`(?:^|[^a-z0-9])(?:${BETTING.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|')})(?=$|[^a-z0-9])`);

/** True when text (after removing league sponsor names) still refers to betting or paid promotion. */
export function mentionsBetting(text = '') {
  return BETTING_RE.test(fold(neutralizeSponsors(text)));
}

export function isPaywalled(html = '', url = '') {
  const u = fold(url);
  if (/\/(premium|exclusivo|assinantes?|opiniao)\//.test(u)) return true;
  if (!html) return false;
  const h = fold(html);
  return /"isaccessibleforfree"\s*:\s*"?false/.test(h)
    || /property="article:premium" content="true"/.test(h)
    || /name="paywall" content="(?:true|paid|premium)"/.test(h)
    || /exclusivo (?:para )?assinantes|reservado a assinantes|conteudo exclusivo para assinantes/.test(h)
    || /class="[^"]*(?:paywall|piano-paywall|is-premium-article|obs-paywall)/.test(h);
}

const NOISE_START = /^(leia tambem|leia mais|veja tambem|veja ainda|confira tambem|saiba mais|siga o|siga-nos|subscreva|newsletter|receba (?:as|em)|adicione|descarregue|foto:|fotos?:|imagem:|legenda:|creditos:|video:|relacionad[ao]s?:|artigo relacionado|ver tambem|leia aqui|ouca|oica|para poder usar|tem alguma questao|publicidade)/;
const NOISE_ANY = /(whatsapp|google news|copiado ao portapapeis|direitos reservados|politica de privacidade|termos e condicoes|registe-se|iniciar sessao|palavra-passe|efectue login|efetue login|efectue o seu registo|pic\.twitter\.com|twitter\.com\/|instagram\.com\/|tiktok\.com\/|facebook\.com\/|youtube\.com\/|https?:\/\/)/;

/** Promotional, navigation or embed paragraphs that are not part of the story. */
export function isNoiseParagraph(text = '') {
  const t = fold(text).trim();
  if (t.length < 25) return true;
  if (NOISE_START.test(t) || NOISE_ANY.test(t)) return true;
  // Bylines such as "10 Nov 2026 | 11:18 | Por".
  if (/^\d{1,2}\s+\w{3,9}\.?\s+\d{4}\s*\|/.test(t) || /^por\s+[\w\s.]{2,40}$/.test(t)) return true;
  if (mentionsBetting(text)) return true;
  // Embedded tweets / social posts end with "— Name (@handle) Month DD, YYYY".
  if (/\(@\w+\)\s+\w+\s+\d{1,2},\s+\d{4}$/.test(text.trim())) return true;
  return false;
}
