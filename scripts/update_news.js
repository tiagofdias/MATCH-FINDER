/**
 * update_news.js — Aggregates live Portuguese sports news from top official feeds.
 * Parses authentic publication timestamps and extracts high-resolution article images.
 * Enforces a strict 24-hour window for fresh sports news.
 */

import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const SOURCES = [
  { id: 'record', name: 'Record', color: '#e63946', url: 'https://www.record.pt/rss' },
  { id: 'maisfutebol', name: 'Maisfutebol', color: '#00b4d8', url: 'https://maisfutebol.iol.pt/rss' },
  { id: 'zerozero', name: 'ZeroZero', color: '#2a9d8f', url: 'https://www.zerozero.pt/rss/noticias.php' },
  { id: 'rtp', name: 'RTP Desporto', color: '#3a86ff', url: 'https://www.rtp.pt/noticias/rss/desporto' },
  { id: 'noticiasaominuto', name: 'Notícias ao Minuto', color: '#e76f51', url: 'https://www.noticiasaominuto.com/rss/desporto' },
  { id: 'glorioso1904', name: 'Glorioso 1904', color: '#f15bb5', url: 'https://glorioso1904.pt/feed/' },
  { id: 'leonino', name: 'Leonino', color: '#00f5d4', url: 'https://leonino.pt/feed/' },
  { id: 'bolanarede', name: 'Bola na Rede', color: '#fee440', url: 'https://bolanarede.pt/feed/' },
  { id: 'observador', name: 'Observador', color: '#00bbf9', url: 'https://observador.pt/seccao/desporto/feed/' },
  { id: 'sapo', name: 'SAPO Desporto', color: '#06d6a0', url: 'https://desporto.sapo.pt/rss' },
  { id: 'ojogo', name: 'O Jogo', color: '#f77f00', type: 'custom_ojogo' },
  { id: 'abola', name: 'A Bola', color: '#d62828', type: 'custom_abola' },
];

function decodeHtmlEntities(str) {
  if (!str) return '';
  let text = str;

  for (let pass = 0; pass < 3; pass++) {
    text = text
      .replace(/&lt;!\[CDATA\[([\s\S]*?)\]\]&gt;/gi, '$1')
      .replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, '$1')
      .replace(/\{[A-Z_]+\|[0-9a-zA-Z_-]+\|([^}]+)\}/gi, '$1')
      .replace(/\{[A-Z_]+\|([^}]+)\}/gi, '$1')
      .replace(/&#0*39;/gi, "'")
      .replace(/&#0*34;/gi, '"')
      .replace(/&#x27;/gi, "'")
      .replace(/&#x22;/gi, '"')
      .replace(/&quot;/gi, '"')
      .replace(/&apos;/gi, "'")
      .replace(/&amp;/gi, '&')
      .replace(/&lt;/gi, '<')
      .replace(/&gt;/gi, '>')
      .replace(/&#(\d+);/g, (_, dec) => String.fromCharCode(Number(dec)))
      .replace(/&#x([0-9a-f]+);/gi, (_, hex) => String.fromCharCode(parseInt(hex, 16)))
      .replace(/&#x20AC;/gi, '€')
      .replace(/&euro;/gi, '€')
      .replace(/&nbsp;/gi, ' ')
      .replace(/&aacute;/gi, 'á')
      .replace(/&eacute;/gi, 'é')
      .replace(/&iacute;/gi, 'í')
      .replace(/&ó/gi, 'ó')
      .replace(/&oacute;/gi, 'ó')
      .replace(/&ú/gi, 'ú')
      .replace(/&uacute;/gi, 'ú')
      .replace(/&atilde;/gi, 'ã')
      .replace(/&otilde;/gi, 'õ')
      .replace(/&acirc;/gi, 'â')
      .replace(/&ecirc;/gi, 'ê')
      .replace(/&ccedil;/gi, 'ç')
      .replace(/&Aacute;/gi, 'Á')
      .replace(/&Eacute;/gi, 'É')
      .replace(/&Iacute;/gi, 'Í')
      .replace(/&Oacute;/gi, 'Ó')
      .replace(/&Uacute;/gi, 'Ú')
      .replace(/&Atilde;/gi, 'Ã')
      .replace(/&Otilde;/gi, 'Õ')
      .replace(/&Acirc;/gi, 'Â')
      .replace(/&Ecirc;/gi, 'Ê')
      .replace(/&Ccedil;/gi, 'Ç')
      .replace(/&ndash;/gi, '–')
      .replace(/&mdash;/gi, '—');
  }

  return text;
}

function extractImage(rawXml) {
  const decoded = decodeHtmlEntities(rawXml);
  const isGenericLogo = (url) => {
    if (!url) return true;
    const u = url.toLowerCase();
    return u.includes('site-logo') || u.includes('site-icon') || u.includes('header-logo') || u.includes('favicon') || u.includes('googleusercontent') || u.includes('rtp-deporto_default');
  };

  const mediaMatch = decoded.match(/<media:(?:content|thumbnail)[^>]+url=["']([^"']+)["']/i);
  if (mediaMatch && !isGenericLogo(mediaMatch[1])) return mediaMatch[1];

  const encMatch = decoded.match(/<enclosure[^>]+url=["']([^"']+)["']/i);
  if (encMatch && encMatch[1].match(/\.(jpg|jpeg|png|webp)/i) && !isGenericLogo(encMatch[1])) return encMatch[1];

  const imgMatch = decoded.match(/<img[^>]+src=["']([^"']+)["']/i);
  if (imgMatch && !isGenericLogo(imgMatch[1]) && !imgMatch[1].includes('feedburner') && !imgMatch[1].includes('tracker')) {
    return imgMatch[1];
  }

  return null;
}

function cleanHtmlSnippet(rawXml) {
  if (!rawXml) return '';
  let text = decodeHtmlEntities(rawXml);
  text = text
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<[^>]+>/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  if (/^página \d+/i.test(text) || /^ver cobertura completa/i.test(text) || text.length < 5) {
    return '';
  }

  return text;
}

function cleanArticleParagraph(text) {
  if (!text) return '';
  let str = text.trim();

  // 1. If paragraph starts with related news titles block before main sentence starting with (O|A|Os|As|Um|Uma) + Capitalized Subject + Verb
  const match = str.match(/\b(?:O|A|Os|As|Um|Uma|Este|Esta)\s+[A-Z][a-zâêîôûãõáéíóúç-]{2,40}\s+(?:venceu|empatou|perdeu|anunciou|oficializou|assinou|renovou|cumpriu|igualou|chegou|foi|é|era|será|tem|tinha|deixa|ruma|reforça|marca|bisou|marcou|orientou|garantiu|destacou|afirmou|sublinhou|referiu|iniciou)\b/i);

  if (match && match.index > 30) {
    str = str.slice(match.index).trim();
  }

  return str.trim();
}

function cleanTitle(rawTitle) {
  if (!rawTitle) return '';
  let title = cleanHtmlSnippet(rawTitle);
  // Strip trailing publisher branding ONLY when separated by spaces before and after dash/pipe
  // e.g. "Title text - Notícias ao Minuto" or "Title text | Observador"
  title = title.replace(/\s+[-–—|]\s+(?:Notícias ao Minuto|O Jogo|Record|RTP|SAPO|Maisfutebol|ZeroZero|Observador|Glorioso 1904|Leonino|Bola na Rede|A Bola|Desporto|IOL|IOnline|Jornal de Notícias|Diário de Notícias|[A-Z0-9\s.]{2,20})$/i, '');
  return title.trim();
}

function extractTitleFromBlock(rawBlock) {
  if (!rawBlock) return '';

  let titleHtml = '';
  const hMatch = rawBlock.match(/<h[1-4][^>]*>([\s\S]*?)<\/h[1-4]>/i);
  if (hMatch) {
    titleHtml = hMatch[1];
  } else {
    const classMatch = rawBlock.match(/class=["'][^"']*(?:title|headline|artigo-titulo|card-title)[^"']*["'][^>]*>([\s\S]*?)<\/(?:div|span|h\d|a)>/i);
    if (classMatch) {
      titleHtml = classMatch[1];
    } else {
      const aMatch = rawBlock.match(/<a[^>]*>([\s\S]*?)<\/a>/i);
      if (aMatch) titleHtml = aMatch[1];
    }
  }

  if (!titleHtml) titleHtml = rawBlock;

  let title = cleanHtmlSnippet(titleHtml);

  // Deduplicate repeated title halves (e.g. "Title text Category Title text")
  const words = title.split(' ');
  const halfLen = Math.floor(words.length / 2);
  if (halfLen >= 3) {
    const firstHalf = words.slice(0, halfLen).join(' ');
    const secondHalf = words.slice(words.length - halfLen).join(' ');
    if (firstHalf.toLowerCase() === secondHalf.toLowerCase()) {
      title = firstHalf;
    }
  }

  return cleanTitle(title);
}

function isAdOrNoiseParagraph(text) {
  if (!text || text.length < 35) return true;

  const t = text.toLowerCase();

  // 1. Social media embeds, raw handles, tweet quotes
  if (
    /https?:\/\//i.test(text) ||
    t.startsWith('your ') ||
    t.includes('twitter.com') ||
    t.includes('x.com') ||
    t.includes('instagram.com') ||
    t.includes('tiktok.com') ||
    t.includes('facebook.com') ||
    t.startsWith('foto:') ||
    t.startsWith('imagem:')
  ) {
    return true;
  }

  // 2. Clickbait ads, insurance, car reviews, gambling/betting promos
  if (
    t.includes('seguro de vida') ||
    t.includes('jogos para apostar') ||
    t.includes('renault clio') ||
    t.includes('novo renault') ||
    t.includes('patrocinado por') ||
    t.includes('publieditorial') ||
    t.includes('conteúdo patrocinado') ||
    t.includes('brand\'s life') ||
    t.includes('marca registada') ||
    t.includes('publicidade') ||
    t.includes('parceria comercial') ||
    t.includes('o microfone gaming') ||
    t.includes('bestseller da aliexpress') ||
    t.includes('cupão de desconto') ||
    t.includes('código promocional') ||
    t.includes('casa de apostas') ||
    t.includes('solverde.pt') ||
    t.includes('betano') ||
    t.includes('placard.pt')
  ) {
    return true;
  }

  // 3. Publisher call-to-actions, newsletter, app download, related reading
  if (
    t.startsWith('leia também') ||
    t.startsWith('veja também') ||
    t.startsWith('confira também') ||
    t.startsWith('saiba mais') ||
    t.startsWith('siga o') ||
    t.startsWith('siga-nos') ||
    t.startsWith('subscreva') ||
    t.startsWith('newsletter') ||
    (t.includes('vives o desporto como nós') && t.includes('adicione a bola')) ||
    t.includes('copiado ao portapapeis') ||
    t.includes('descarregue a app') ||
    t.includes('receba as notícias no whatsapp') ||
    t.includes('direitos reservados') ||
    t.includes('politica de privacidade') ||
    t.includes('termos e condições') ||
    t.includes('ver todas as notícias') ||
    t.includes('destaques') ||
    t.includes('últimas') ||
    t.includes('a não perder') ||
    t.includes('palavra-passe') ||
    t.includes('registe-se') ||
    t.includes('iniciar sessão')
  ) {
    return true;
  }

  // 4. Related news cards / headline boxes embedded in paragraph lists
  if (/^[A-Z][^:]{3,40}:\s*["'«]/i.test(text) || (text.length < 90 && !/[.!?"]$/.test(text) && (t.includes('atacado') || t.includes('reencontro')))) {
    return true;
  }

  return false;
}

function isBettingOrCasinoContent(title = '', snippet = '', url = '', image = '') {
  const text = `${title || ''} ${snippet || ''} ${url || ''} ${image || ''}`.toLowerCase();
  const keywords = [
    'betano', 'solverde', 'betclic', 'bwin', 'placard', 'estoril sol', 'esc online',
    'luckia', 'leovegas', 'pokerstars', 'bacana', 'casinoportugal', '888casino',
    '888.pt', 'moosh', 'bet365', 'betfair', '1xbet', 'casino', 'casinos',
    'mercados de aposta', 'mercado de apostas', 'casa de apostas', 'casas de apostas',
    'jogos de casino', 'slots', 'roleta', 'blackjack', 'poker', 'freebets', 'free bets',
    'bónus de boas-vindas', 'odds', 'odd', 'bookmaker', 'gambling', 'betting', 'publieditorial',
    'patrocinado'
  ];
  return keywords.some((kw) => text.includes(kw));
}

function parsePortugueseDate(dateStr) {
  if (!dateStr) return null;
  let str = dateStr.trim();

  if (/([+-]\d{2}:?\d{2}|Z)$/i.test(str)) {
    const d = new Date(str);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }

  if (/^\d{4}-\d{2}-\d{2}[\sT]\d{2}:\d{2}(:\d{2})?$/i.test(str)) {
    str = str.replace(' ', 'T') + '+01:00';
    const d = new Date(str);
    return isNaN(d.getTime()) ? null : d.toISOString();
  }

  const d = new Date(str);
  return isNaN(d.getTime()) ? null : d.toISOString();
}

function isPaywalledArticle(html = '', title = '', url = '') {
  const titleLower = (title || '').toLowerCase();
  const urlLower = (url || '').toLowerCase();

  // 1. Explicit Title or URL keywords anywhere in string
  if (
    titleLower.includes('exclusivo') ||
    titleLower.includes('premium') ||
    titleLower.includes('assinante') ||
    urlLower.includes('/premium/') ||
    urlLower.includes('/exclusivo/') ||
    urlLower.includes('/opiniao/') ||
    urlLower.includes('/assinantes/')
  ) {
    return true;
  }

  if (!html) return false;

  const htmlLower = html.toLowerCase();

  // 2. Schema.org JSON-LD or Meta tags check
  if (
    html.includes('"isAccessibleForFree":false') ||
    html.includes('"isAccessibleForFree": false') ||
    html.includes('"isAccessibleForFree": "false"') ||
    html.includes('"isAccessibleForFree":"false"') ||
    htmlLower.includes('isaccessibleforfree":false') ||
    html.includes('property="article:premium" content="true"') ||
    html.includes('name="paywall" content="true"') ||
    html.includes('name="paywall" content="paid"') ||
    html.includes('name="paywall" content="premium"') ||
    html.includes('property="paywall:type" content="subscriber"')
  ) {
    return true;
  }

  // 3. Text content markers on article webpage
  if (
    htmlLower.includes('exclusivo para assinantes') ||
    htmlLower.includes('conteúdo exclusivo para assinantes') ||
    htmlLower.includes('exclusivo assinante') ||
    htmlLower.includes('artigo exclusivo') ||
    htmlLower.includes('reservado a assinantes') ||
    htmlLower.includes('leitura exclusiva')
  ) {
    return true;
  }

  // 4. Paywall DOM containers & subscriber gate CSS classes
  if (
    htmlLower.includes('class="paywall') ||
    htmlLower.includes('id="paywall') ||
    htmlLower.includes('piano-paywall') ||
    htmlLower.includes('is-premium-article') ||
    htmlLower.includes('obs-paywall') ||
    htmlLower.includes('exclusivo-assinante')
  ) {
    return true;
  }

  return false;
}

async function resolveArticleMeta(link, title = '') {
  if (!link) return null;
  try {
    const res = await fetch(link, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
        'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,image/webp,*/*;q=0.8',
      },
      signal: AbortSignal.timeout(10000),
    });
    if (!res.ok) return null;

    const html = await res.text();
    const isPaywalled = isPaywalledArticle(html, title, link);

    let pubDate = null;
    const pubDateMatch =
      html.match(/<meta[^>]+property=["']article:published_time["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']article:published_time["']/i);
    if (pubDateMatch && pubDateMatch[1]) {
      pubDate = parsePortugueseDate(pubDateMatch[1]);
    }

    // 1. Resolve Image
    let image = null;
    const ogMatch =
      html.match(/<meta[^>]+property=["']og:image(?::secure_url)?["'][^>]+content=["']([^"']+)["']/i) ||
      html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image(?::secure_url)?["']/i);
    if (ogMatch && ogMatch[1] && !ogMatch[1].includes('logo') && !ogMatch[1].includes('favicon') && !ogMatch[1].includes('googleusercontent')) {
      const url = ogMatch[1].replace(/&amp;/g, '&');
      if (url.startsWith('http')) image = url;
    }

    if (!image) {
      const twMatch =
        html.match(/<meta[^>]+name=["']twitter:image["'][^>]+content=["']([^"']+)["']/i) ||
        html.match(/<meta[^>]+content=["']([^"']+)["'][^>]+name=["']twitter:image["']/i);
      if (twMatch && twMatch[1] && !twMatch[1].includes('logo') && !twMatch[1].includes('favicon') && !twMatch[1].includes('googleusercontent')) {
        const url = twMatch[1].replace(/&amp;/g, '&');
        if (url.startsWith('http')) image = url;
      }
    }

    // 3. Extract Full Complete Article Paragraphs for In-App Reader
    const paragraphs = [];
    
    // First, strip global non-content sections
    let scopedHtml = html
      .replace(/<script[\s\S]*?<\/script>/gi, '')
      .replace(/<style[\s\S]*?<\/style>/gi, '')
      .replace(/<header[\s\S]*?<\/header>/gi, '')
      .replace(/<footer[\s\S]*?<\/footer>/gi, '')
      .replace(/<nav[\s\S]*?<\/nav>/gi, '')
      .replace(/<aside[\s\S]*?<\/aside>/gi, '');

    // Next, strip recommendation/related news divs/lists from page bottom
    scopedHtml = scopedHtml
      .replace(/<div[^>]*class=["'][^"']*(?:related|recomenda|outras-noticias|outras_noticias|mais-lidas|destaques|sidebar|comments|author|footer|tags|extra-news|read-more|veja-tambem)[^"']*["'][\s\S]*?<\/div>/gi, '')
      .replace(/<ul[^>]*class=["'][^"']*(?:related|recomenda|outras|destaques)[^"']*["'][\s\S]*?<\/ul>/gi, '');

    // Isolate specific main article container if available
    const bodyContainerMatch =
      scopedHtml.match(/<div[^>]*class=["'][^"']*(?:news-body|news-text|article-body|artigo-corpo|content-body|news-content|article-content)[^"']*["'][^>]*>([\s\S]*?)<\/div>/i) ||
      scopedHtml.match(/<article[\s\S]*?<\/article>/i);

    const targetHtml = bodyContainerMatch ? bodyContainerMatch[0] : scopedHtml;

    const pMatches = targetHtml.match(/<p[^>]*>([\s\S]*?)<\/p>/gi) || [];
    for (const p of pMatches) {
      let text = cleanHtmlSnippet(p);
      text = text
        .replace(/Adicione A BOLA[\s\S]*?Copiado ao portapapeis/gi, '')
        .replace(/[\/\s]*Estrelas &amp; Lifestyle[\/\s]*/gi, '')
        .replace(/^.*?(?:Leia também|Veja também|Artigo relacionado|Relacionadas):\s*/i, '')
        .trim();

      text = cleanArticleParagraph(text);

      // Skip photo credits or location tags
      if (/^(?:Estádio|Foto:|Imagem:|Legenda:|Créditos:|Adicionar como fonte)/i.test(text)) {
        continue;
      }

      if (!isAdOrNoiseParagraph(text)) {
        if (paragraphs.length === 0 || paragraphs[paragraphs.length - 1] !== text) {
          paragraphs.push(text);
        }
      }

      // Hard cap at 6 paragraphs per article to strictly prevent 2nd/3rd article leaks
      if (paragraphs.length >= 6) break;
    }

    return { image, pubDate, isPaywalled, paragraphs };
  } catch {}
  return null;
}

async function mapConcurrent(items, limit, fn) {
  const results = [];
  for (let i = 0; i < items.length; i += limit) {
    const chunk = items.slice(i, i + limit);
    const chunkRes = await Promise.all(chunk.map(fn));
    results.push(...chunkRes);
  }
  return results;
}

async function fetchABolaDirect() {
  try {
    const res = await fetch('https://www.abola.pt/ultimas-noticias', {
      signal: AbortSignal.timeout(15000),
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
    });
    if (!res.ok) return [];

    const html = await res.text();
    const articleBlocks = html.match(/<article[\s\S]*?<\/article>/gi) || [];

    const now = Date.now();
    const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

    const rawCandidates = [];
    let idx = 0;
    for (const block of articleBlocks) {
      idx++;
      const linkMatch = block.match(/href=["'](https:\/\/www\.abola\.pt\/noticias\/[^\s"']+)["']/i);
      if (!linkMatch) continue;
      const link = linkMatch[1];

      const imgMatch = block.match(/srcset=["'](https:\/\/sportal365images\.com[^\s"']+)["']/i) || block.match(/src=["'](https:\/\/sportal365images\.com[^\s"']+)["']/i);
      let image = imgMatch ? imgMatch[1].replace(/&amp;/g, '&').split(' ')[0] : null;

      const titleMatch = block.match(/data-cy="article-title"[^>]*>([\s\S]*?)<\/a>/i);
      let title = titleMatch ? cleanHtmlSnippet(titleMatch[1]) : '';

      if (link && title && title.length > 10) {
        rawCandidates.push({ link, title, image, idx });
      }
    }

    const items = [];
    const resolved = await mapConcurrent(rawCandidates, 2, async (cand) => {
      const meta = await resolveArticleMeta(cand.link, cand.title);
      return { cand, meta };
    });

    for (const { cand, meta } of resolved) {
      if (!meta || meta.isPaywalled || isPaywalledArticle(null, cand.title, cand.link) || isBettingOrCasinoContent(cand.title, '', cand.link, cand.image || meta.image)) {
        continue;
      }
      let image = meta.image || cand.image;
      if (image && image.includes('fit(')) {
        image = image.replace(/fit\(\d+:\d+\)/gi, 'autocrop(1200:630)');
      }

      const pubDate = meta.pubDate;
      if (!pubDate) continue;
      const itemTime = new Date(pubDate).getTime();

      if (isNaN(itemTime) || (now - itemTime) > TWENTY_FOUR_HOURS_MS || itemTime > now + 3600000) {
        continue;
      }

      const hashStr = `abola-${cand.link}-${cand.title}-${cand.idx}`;
      const id = `news-${crypto.createHash('md5').update(hashStr).digest('hex').slice(0, 16)}`;
      const firstP = meta.paragraphs && meta.paragraphs.length > 0 ? meta.paragraphs[0] : '';
      const snippetText = firstP ? (firstP.length > 220 ? `${firstP.slice(0, 220)}…` : firstP) : '';

      items.push({
        id,
        title: cand.title,
        link: cand.link,
        snippet: snippetText,
        pubDate,
        source: 'A Bola',
        sourceId: 'abola',
        sourceColor: '#d62828',
        category: 'Desporto',
        image,
        paragraphs: meta.paragraphs || [],
      });
    }

    return items;
  } catch (err) {
    console.error('  ✖ [A Bola Direct] Error:', err.message);
    return [];
  }
}

async function fetchOJogoDirect() {
  try {
    const res = await fetch('https://www.ojogo.pt', {
      signal: AbortSignal.timeout(15000),
      headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36' },
    });
    if (!res.ok) return [];

    const html = await res.text();
    const articleBlocks = html.match(/<article[\s\S]*?<\/article>/gi) || [];

    const now = Date.now();
    const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

    const rawCandidates = [];
    let idx = 0;
    for (const block of articleBlocks) {
      idx++;
      const href = (block.match(/href=["']([^"']+)["']/i) || [])[1] || '';
      const img = (block.match(/(?:src|data-src|srcset)=["']([^"'\s]+)["']/i) || [])[1] || '';
      let title = extractTitleFromBlock(block);

      if (href && title && title.length > 15) {
        const link = href.startsWith('http') ? href : `https://www.ojogo.pt${href}`;
        rawCandidates.push({ link, title, img, idx });
      }
    }

    const items = [];
    const resolved = await mapConcurrent(rawCandidates, 2, async (cand) => {
      const meta = await resolveArticleMeta(cand.link, cand.title);
      return { cand, meta };
    });

    for (const { cand, meta } of resolved) {
      if (!meta || meta.isPaywalled || isPaywalledArticle(null, cand.title, cand.link) || isBettingOrCasinoContent(cand.title, '', cand.link, cand.img || meta.image)) {
        continue;
      }
      const image = cand.img && !cand.img.includes('logo') ? cand.img.replace(/&amp;/g, '&') : meta.image;
      const pubDate = meta.pubDate;
      if (!pubDate) continue;
      const itemTime = new Date(pubDate).getTime();

      if (isNaN(itemTime) || (now - itemTime) > TWENTY_FOUR_HOURS_MS || itemTime > now + 3600000) {
        continue;
      }

      const hashStr = `ojogo-${cand.link}-${cand.title}-${cand.idx}`;
      const id = `news-${crypto.createHash('md5').update(hashStr).digest('hex').slice(0, 16)}`;
      const firstP = meta.paragraphs && meta.paragraphs.length > 0 ? meta.paragraphs[0] : '';
      const snippetText = firstP ? (firstP.length > 220 ? `${firstP.slice(0, 220)}…` : firstP) : '';

      items.push({
        id,
        title: cand.title,
        link: cand.link,
        snippet: snippetText,
        pubDate,
        source: 'O Jogo',
        sourceId: 'ojogo',
        sourceColor: '#f77f00',
        category: 'Desporto',
        image,
        paragraphs: meta.paragraphs || [],
      });
    }

    return items;
  } catch (err) {
    console.error('  ✖ [O Jogo Direct] Error:', err.message);
    return [];
  }
}

async function parseItemsFromXml(xmlText, sourceConfig) {
  const itemMatches = xmlText.match(/<item[\s\S]*?<\/item>/gi) || [];
  const now = Date.now();
  const TWENTY_FOUR_HOURS_MS = 24 * 60 * 60 * 1000;

  const rawCandidates = [];
  let idx = 0;
  for (const itemXml of itemMatches) {
    idx++;
    const rawTitle = (itemXml.match(/<title>([\s\S]*?)<\/title>/i) || [])[1] || '';
    const rawLink = (itemXml.match(/<link>([\s\S]*?)<\/link>/i) || [])[1] || '';
    const rawPubDate = (itemXml.match(/<pubDate>([\s\S]*?)<\/pubDate>/i) || [])[1] || '';
    const rawDesc = (itemXml.match(/<description>([\s\S]*?)<\/description>/i) || [])[1] || '';
    const rawCategory = (itemXml.match(/<category>([\s\S]*?)<\/category>/i) || [])[1] || 'Desporto';

    let image = extractImage(itemXml);
    let title = cleanTitle(rawTitle);

    if (!title || /^página \d+/i.test(title) || title.length < 10) {
      continue;
    }

    const link = (rawLink.match(/https?:\/\/[^\s<"']+/i) || [])[0] || '';
    const snippet = cleanHtmlSnippet(rawDesc);
    let pubDateIso = parsePortugueseDate(rawPubDate);

    if (link && title) {
      rawCandidates.push({ link, title, snippet, pubDateIso, rawCategory, image, idx });
    }
  }

  const resolved = await mapConcurrent(rawCandidates, 6, async (cand) => {
    // RSS already supplies publisher, publication date and summary. A blocked
    // article page must not erase an otherwise valid feed item or invent a date.
    const meta = { pubDate: cand.pubDateIso, image: cand.image, paragraphs: [] };
    return { cand, meta };
  });

  const items = [];
  for (const { cand, meta } of resolved) {
    if (!meta || meta.isPaywalled || isPaywalledArticle(null, cand.title, cand.link) || isBettingOrCasinoContent(cand.title, cand.snippet, cand.link, cand.image || meta.image)) {
      continue;
    }
    const image = meta.image || cand.image;
    const pubDateIso = meta.pubDate || cand.pubDateIso;
    const metaParagraphs = meta.paragraphs || [];

    if (!pubDateIso) continue;

    const itemTime = new Date(pubDateIso).getTime();
    if (isNaN(itemTime) || (now - itemTime) > TWENTY_FOUR_HOURS_MS || itemTime > now + 3600000) {
      continue;
    }

    const hashStr = `${sourceConfig.id}-${cand.link}-${cand.title}-${cand.idx}`;
    const id = `news-${crypto.createHash('md5').update(hashStr).digest('hex').slice(0, 16)}`;
    const effectiveSnippet = cand.snippet || (metaParagraphs.length > 0 ? metaParagraphs[0] : '');

    items.push({
      id,
      title: cand.title,
      link: cand.link,
      snippet: effectiveSnippet.length > 220 ? `${effectiveSnippet.slice(0, 220)}…` : effectiveSnippet,
      pubDate: pubDateIso,
      source: sourceConfig.name,
      sourceId: sourceConfig.id,
      sourceColor: sourceConfig.color,
      category: cleanHtmlSnippet(cand.rawCategory) || 'Desporto',
      image,
      paragraphs: metaParagraphs,
    });
  }

  return items;
}

async function fetchNews() {
  console.log('╔══════════════════════════════════════════════════════╗');
  console.log('║ Ingesting Fresh 24H Portuguese Sports News & Images  ║');
  console.log('╚══════════════════════════════════════════════════════╝\n');

  const allArticles = [];
  const seenLinks = new Set();
  const seenTitles = new Set();

  for (const src of SOURCES) {
    try {
      if (src.type === 'custom_ojogo') {
        const directOJogo = await fetchOJogoDirect();
        let addedDirect = 0;
        for (const item of directOJogo) {
          const normTitle = item.title.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (!seenLinks.has(item.link) && !seenTitles.has(normTitle)) {
            seenLinks.add(item.link);
            seenTitles.add(normTitle);
            allArticles.push(item);
            addedDirect++;
          }
        }
        console.log(`  ✔ [${src.name}] Ingested ${addedDirect} 24h articles with authentic cover images`);
        continue;
      }

      if (src.type === 'custom_abola') {
        const directABola = await fetchABolaDirect();
        let addedABola = 0;
        for (const item of directABola) {
          const normTitle = item.title.toLowerCase().replace(/[^a-z0-9]/g, '');
          if (!seenLinks.has(item.link) && !seenTitles.has(normTitle)) {
            seenLinks.add(item.link);
            seenTitles.add(normTitle);
            allArticles.push(item);
            addedABola++;
          }
        }
        console.log(`  ✔ [${src.name}] Ingested ${addedABola} 24h articles with authentic cover images`);
        continue;
      }

      const res = await fetch(src.url, {
        signal: AbortSignal.timeout(15000),
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
          'Accept': 'application/rss+xml, application/xml, text/xml, */*',
        },
      });

      if (!res.ok) {
        console.warn(`  ✖ [${src.name}] HTTP ${res.status}`);
        continue;
      }

      const contentType = res.headers.get('content-type') || '';
      const buffer = await res.arrayBuffer();

      let encoding = 'utf-8';
      if (contentType.toLowerCase().includes('iso-8859-1') || contentType.toLowerCase().includes('latin1') || contentType.toLowerCase().includes('windows-1252')) {
        encoding = 'iso-8859-1';
      } else {
        const utfTest = new TextDecoder('utf-8').decode(buffer);
        const xmlDeclMatch = utfTest.match(/<\?xml[^>]+encoding=["']([^"']+)["']/i);
        if (xmlDeclMatch && xmlDeclMatch[1].toLowerCase().includes('iso-8859-1')) {
          encoding = 'iso-8859-1';
        } else if (utfTest.includes('\uFFFD')) {
          encoding = 'iso-8859-1';
        }
      }

      const xmlText = new TextDecoder(encoding).decode(buffer);
      const parsed = await parseItemsFromXml(xmlText, src);

      let addedCount = 0;
      for (const item of parsed) {
        const normTitle = item.title.toLowerCase().replace(/[^a-z0-9]/g, '');
        if (!seenLinks.has(item.link) && !seenTitles.has(normTitle)) {
          seenLinks.add(item.link);
          seenTitles.add(normTitle);
          allArticles.push(item);
          addedCount++;
        }
      }

      console.log(`  ✔ [${src.name}] Ingested ${addedCount} 24h articles (${encoding})`);
    } catch (err) {
      console.error(`  ✖ [${src.name}] Error:`, err.message);
    }
  }

  allArticles.sort((a, b) => new Date(b.pubDate) - new Date(a.pubDate));

  const outputPath = path.resolve(__dirname, '../frontend/public/news.json');
  if (!allArticles.length) {
    console.error('No valid articles fetched; keeping the last successful archive.');
    process.exitCode = 1;
    return;
  }
  const pendingPath = `${outputPath}.pending`;
  fs.writeFileSync(pendingPath, JSON.stringify(allArticles, null, 2), 'utf-8');
  fs.renameSync(pendingPath, outputPath);

  console.log('\n╔══════════════════════════════════════════════════════╗');
  console.log(`║ Complete! Total ${allArticles.length} 24h articles saved.`);
  console.log(`║ Output: ${outputPath}`);
  console.log('╚══════════════════════════════════════════════════════╝');
}

fetchNews();
