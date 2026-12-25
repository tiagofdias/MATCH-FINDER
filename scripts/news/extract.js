/**
 * Turns article HTML into clean paragraphs and page metadata.
 * Only the story text is kept: no embeds, galleries, related links, promos or ads.
 */
import { JSDOM, VirtualConsole } from 'jsdom';
import { Readability } from '@mozilla/readability';
import { fold, isNoiseParagraph, mentionsBetting, neutralizeSponsors, decodeEntities } from './clean.js';

const quiet = new VirtualConsole();

function dom(html, url) {
  // Alpine/Vue attributes (@click, :class, x-on:...) make jsdom throw; they are irrelevant to the text.
  const safe = String(html).replace(/\s(?:@|:|x-on:|v-on:)[\w.:-]+(?:=(?:"[^"]*"|'[^']*'|[^\s>]+))?/g, '');
  return new JSDOM(safe, { url, virtualConsole: quiet });
}

function meta(doc, ...names) {
  for (const name of names) {
    const el = doc.querySelector(`meta[property="${name}"], meta[name="${name}"], meta[itemprop="${name}"]`);
    const value = el?.getAttribute('content');
    if (value) return decodeEntities(value).trim();
  }
  return '';
}

function jsonLdDate(doc) {
  for (const script of doc.querySelectorAll('script[type="application/ld+json"]')) {
    const match = script.textContent.match(/"datePublished"\s*:\s*"([^"]+)"/);
    if (match) return match[1];
  }
  return '';
}

function lisbonOffsetMinutes(utcGuess) {
  const name = new Intl.DateTimeFormat('en-US', { timeZone: 'Europe/Lisbon', timeZoneName: 'shortOffset' })
    .formatToParts(utcGuess).find(p => p.type === 'timeZoneName')?.value || 'GMT';
  const m = name.match(/GMT([+-])(\d{1,2})(?::(\d{2}))?/);
  return m ? (m[1] === '-' ? -1 : 1) * (Number(m[2]) * 60 + Number(m[3] || 0)) : 0;
}

export function toIsoDate(value) {
  if (!value) return null;
  const str = String(value).trim();
  // Portuguese sites sometimes omit the offset: that is Lisbon wall-clock time.
  if (/^\d{4}-\d{2}-\d{2}[ T]\d{2}:\d{2}(:\d{2})?$/.test(str)) {
    const asUtc = new Date(`${str.replace(' ', 'T')}Z`);
    if (Number.isNaN(asUtc.getTime())) return null;
    return new Date(asUtc.getTime() - lisbonOffsetMinutes(asUtc) * 60000).toISOString();
  }
  const d = new Date(str);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/** A photo for the story: not a logo, a placeholder or an emoji that WordPress turned into an image. */
export function isUsableImage(url = '') {
  return /^https?:\/\//.test(url) && !/(logo|favicon|site-icon|placeholder|default[-_]?image|googleusercontent|rtp-deporto_default|\/emoji\/|\/\/s\.w\.org\/|gravatar)/i.test(url);
}

/**
 * Paragraph text from an article body (HTML string). Drops embeds, link lists,
 * captions, promos and trailing "related story" headlines.
 */
export function paragraphsFromHtml(html, title = '') {
  const doc = dom(`<body>${html}</body>`, 'https://example.invalid/').window.document;
  doc.querySelectorAll('script, style, iframe, figure, figcaption, aside, blockquote, form, nav, table, .twitter-tweet, .instagram-media, [class*="related"], [class*="relacionad"], [class*="newsletter"], [class*="publicidade"], [class*="advert"], [id*="ad-"], [class*="ad-slot"]')
    .forEach(el => el.remove());
  const titleKey = fold(title).replace(/[^a-z0-9]/g, '');
  const out = [];
  for (const p of doc.querySelectorAll('p')) {
    const text = neutralizeSponsors(p.textContent.replace(/\s+/g, ' ').trim());
    if (!text) continue;
    const linkText = [...p.querySelectorAll('a')].reduce((n, a) => n + a.textContent.trim().length, 0);
    if (linkText / text.length > 0.6) continue; // A paragraph that is mostly a link is a "read also" item.
    if (isNoiseParagraph(text)) continue;
    if (fold(text).replace(/[^a-z0-9]/g, '') === titleKey) continue;
    if (out[out.length - 1] !== text) out.push(text);
  }
  // Trailing headlines of other stories: short, no sentence punctuation.
  // Trailing headlines of other stories: short, not ending a sentence (a closing quote only
  // counts when the sentence punctuation sits before it).
  while (out.length > 1 && out[out.length - 1].length < 160 && !/[.!?…]["'»”)]*$/.test(out[out.length - 1])) out.pop();
  return out;
}

const FREE = /gr[aá]tis|gratuit|sem (?:necessidade de |precisar de )?subscri|sinal aberto|canal aberto/i;
const GAME_OR_DAY = /\b\d{1,2}\s+de\s+[a-zç]{4,9}\b|\b\d{1,2}[h:](?:\d{2})?\b.*\s(?:x|vs\.?)\s/i;

/**
 * The days and games listed in a story about free games, one per line, for backend/app/free_offers.py.
 * They are kept apart because the text for reading drops lists and unfinished lines.
 */
export function scheduleLines(html) {
  if (!FREE.test(html)) return [];
  const doc = dom(`<body>${html.replace(/<br\s*\/?>|<\/(?:p|li|h\d|div|tr)>/gi, '\n$&')}</body>`, 'https://example.invalid/').window.document;
  doc.querySelectorAll('script, style, aside, nav').forEach(el => el.remove());
  const lines = doc.body.textContent.split('\n').map(line => line.replace(/\s+/g, ' ').trim());
  return lines.filter(line => line.length < 120 && GAME_OR_DAY.test(line)).slice(0, 80);
}

/** True when a body looks cut short (feed excerpt or "read more" stub). */
export function looksTruncated(paragraphs) {
  const last = paragraphs[paragraphs.length - 1] || '';
  return /(\[…\]|\[\.\.\.\]|…|\.\.\.|ler mais|continuar a ler|leia o artigo completo)\s*$/i.test(last);
}

/**
 * Full article page → { title, paragraphs, image, pubDate, section, paywalled, bettingParagraphs }.
 */
export function parseArticlePage(html, url) {
  const document = dom(html, url).window.document;
  const info = {
    title: meta(document, 'og:title', 'twitter:title') || document.title || '',
    image: meta(document, 'og:image:secure_url', 'og:image', 'twitter:image'),
    pubDate: toIsoDate(meta(document, 'article:published_time', 'datePublished', 'date') || jsonLdDate(document)
      || document.querySelector('time[datetime]')?.getAttribute('datetime')),
    section: meta(document, 'article:section'),
  };
  const article = new Readability(document, { charThreshold: 300 }).parse();
  const body = article?.content || '';
  const bettingParagraphs = (body.match(/<p[\s>][\s\S]*?<\/p>/gi) || []).filter(p => mentionsBetting(p.replace(/<[^>]+>/g, ' '))).length;
  return {
    ...info,
    title: (info.title || article?.title || '').replace(/\s+[-|–—]\s+[^-|–—]{2,40}$/, '').trim(),
    image: isUsableImage(info.image) ? info.image : '',
    paragraphs: paragraphsFromHtml(body, info.title || article?.title || ''),
    schedule: scheduleLines(body),
    bettingParagraphs,
  };
}

export function firstImageIn(html = '') {
  for (const [, src] of String(html).matchAll(/<img[^>]+src=["']([^"']+)["']/gi)) if (isUsableImage(src)) return decodeEntities(src);
  return '';
}
