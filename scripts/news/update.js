/**
 * Builds frontend/public/news.json: sport-only articles, each tagged with one sport,
 * with the complete article text and no betting or sponsored content.
 *
 * An article is published only when ALL hold:
 *   - it comes from a sport section and gets a sport (classify.js);
 *   - its title/lead do not promote betting, and its body is not betting promotion;
 *   - it is not paywalled and its full text was extracted (≥ 2 paragraphs, ≥ 350 chars, not cut short).
 *
 * Articles already in the previous archive are reused without refetching. The archive
 * keeps the last 72 hours. A run that yields nothing keeps the previous file.
 *
 * Usage: node scripts/news/update.js [--out path] [--archive path]
 */
import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { fileURLToPath } from 'url';
import { SOURCES, HEADERS } from './sources.js';
import { classifySport } from './classify.js';
import { decodeEntities, stripTags, mentionsBetting, isPaywalled, neutralizeSponsors } from './clean.js';
import { parseArticlePage, paragraphsFromHtml, scheduleLines, looksTruncated, firstImageIn, isUsableImage, toIsoDate } from './extract.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const arg = (name, fallback) => { const i = process.argv.indexOf(name); return i > -1 ? process.argv[i + 1] : fallback; };
const OUT = path.resolve(arg('--out', path.join(__dirname, '../../frontend/public/news.json')));
const ARCHIVE = path.resolve(arg('--archive', OUT));
const WINDOW_MS = 72 * 3600 * 1000;
const MAX_PER_SOURCE = 60;
const CONCURRENCY = 5;

const now = Date.now();
const recent = iso => { const t = Date.parse(iso); return !Number.isNaN(t) && now - t <= WINDOW_MS && t <= now + 3600000; };

async function get(url, timeout = 15000) {
  const res = await fetch(url, { headers: HEADERS, signal: AbortSignal.timeout(timeout), redirect: 'follow' });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  const buffer = await res.arrayBuffer();
  const type = res.headers.get('content-type') || '';
  let text = new TextDecoder('utf-8').decode(buffer);
  if (/iso-8859-1|latin1|windows-1252/i.test(type) || /<\?xml[^>]+encoding=["']iso-8859-1/i.test(text)) {
    text = new TextDecoder('iso-8859-1').decode(buffer);
  }
  return { text, url: res.url };
}

function tag(xml, name) {
  const m = xml.match(new RegExp(`<${name}[^>]*>([\\s\\S]*?)</${name}>`, 'i'));
  return m ? decodeEntities(m[1]).trim() : '';
}

function feedItems(xml) {
  return (xml.match(/<item[\s\S]*?<\/item>/gi) || []).map(item => ({
    title: stripTags(tag(item, 'title')),
    link: (tag(item, 'link').match(/https?:\/\/[^\s<"']+/) || [''])[0].replace(/[#?]utm_[^#]*$/, ''),
    pubDate: toIsoDate(tag(item, 'pubDate') || tag(item, 'dc:date')),
    category: stripTags(tag(item, 'category')),
    contentHtml: tag(item, 'content:encoded'),
    image: (item.match(/<(?:media:content|media:thumbnail|enclosure)[^>]+url=["']([^"']+)["']/i) || [])[1] || '',
  }));
}

function pageLinks(html, base, pattern) {
  const links = new Set();
  for (const m of html.matchAll(/href=["']([^"'#]+)["']/gi)) {
    try {
      const url = new URL(decodeEntities(m[1]), base).href.replace(/\/$/, '');
      if (pattern.test(url)) links.add(url);
    } catch {}
  }
  return [...links].map(link => ({ link }));
}

async function mapLimit(items, limit, fn) {
  const out = new Array(items.length);
  let next = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (next < items.length) { const i = next++; out[i] = await fn(items[i]); }
  }));
  return out;
}

/** Applies every publication rule. Returns the article or a rejection reason string. */
export function finalize(candidate, source) {
  const title = neutralizeSponsors(candidate.title || '').trim();
  const paragraphs = candidate.paragraphs || [];
  if (!title || title.length < 10) return 'no_title';
  if (!candidate.pubDate || !recent(candidate.pubDate)) return 'old_or_undated';
  if (candidate.paywalled) return 'paywalled';
  if (mentionsBetting(title) || mentionsBetting(paragraphs[0] || '') || (candidate.bettingParagraphs || 0) >= 2) return `betting: ${title}`;
  const sport = classifySport({ link: candidate.link, category: candidate.category, section: candidate.section,
    title, lead: paragraphs[0], body: paragraphs.join(' ') }, source);
  if (!sport) return `not_sport: ${title}`;
  const chars = paragraphs.join(' ').length;
  if (paragraphs.length < 2 || chars < 350 || looksTruncated(paragraphs)) return 'no_full_text';
  const lead = paragraphs[0];
  return {
    id: `news-${crypto.createHash('sha1').update(candidate.link).digest('hex').slice(0, 16)}`,
    title,
    link: candidate.link,
    snippet: lead.length > 220 ? `${lead.slice(0, 217).replace(/\s+\S*$/, '')}…` : lead,
    pubDate: candidate.pubDate,
    source: source.name,
    sourceId: source.id,
    sport,
    image: isUsableImage(candidate.image || '') ? candidate.image : null,
    paragraphs,
    ...(candidate.schedule?.length ? { schedule: candidate.schedule } : {}),
  };
}

async function collect(source, archived, stats) {
  let candidates;
  if (source.kind === 'rss') {
    const { text } = await get(source.url);
    candidates = feedItems(text);
  } else {
    const { text, url } = await get(source.url);
    candidates = pageLinks(text, url, source.linkPattern);
  }
  if (source.linkPattern) candidates = candidates.filter(c => source.linkPattern.test(c.link));
  candidates = candidates.filter(c => c.link && (!c.pubDate || recent(c.pubDate))).slice(0, MAX_PER_SOURCE);

  return mapLimit(candidates, CONCURRENCY, async c => {
    const previous = archived.get(c.link);
    // A stored emoji or logo is not a picture of the story: read that article again.
    if (previous?.paragraphs?.length && previous.sport && !(previous.image && !isUsableImage(previous.image))) {
      stats.reused++;
      return finalize({ ...previous, category: c.category }, source);
    }
    try {
      if (source.fullTextInFeed && c.contentHtml) {
        let image = c.image || firstImageIn(c.contentHtml);
        if (!image) {
          // The feed carries the text but not the picture: read only the page's share image.
          try {
            const page = await get(c.link, 10000);
            stats.fetched++;
            const og = page.text.match(/<meta[^>]+property=["']og:image["'][^>]+content=["']([^"']+)["']/i)
              || page.text.match(/<meta[^>]+content=["']([^"']+)["'][^>]+property=["']og:image["']/i);
            if (og && isUsableImage(og[1])) image = decodeEntities(og[1]);
          } catch {}
        }
        return finalize({ ...c, image, paragraphs: paragraphsFromHtml(c.contentHtml, c.title), schedule: scheduleLines(c.contentHtml),
          bettingParagraphs: (c.contentHtml.match(/<p[\s>][\s\S]*?<\/p>/gi) || []).filter(p => mentionsBetting(stripTags(p))).length,
          paywalled: isPaywalled('', c.link) }, source);
      }
      const page = await get(c.link);
      stats.fetched++;
      const parsed = parseArticlePage(page.text, page.url);
      return finalize({ ...c, link: c.link, title: c.title || parsed.title, pubDate: c.pubDate || parsed.pubDate,
        image: parsed.image || c.image, section: parsed.section, paragraphs: parsed.paragraphs, schedule: parsed.schedule,
        bettingParagraphs: parsed.bettingParagraphs, paywalled: isPaywalled(page.text, c.link) }, source);
    } catch (err) {
      if (process.env.NEWS_DEBUG) console.warn(`[${source.id}] ${c.link}: ${err.message}`);
      return `fetch_error`;
    }
  });
}

async function main() {
  let archive = [];
  try { archive = JSON.parse(fs.readFileSync(ARCHIVE, 'utf8')); } catch {}
  const archived = new Map((Array.isArray(archive) ? archive : []).map(a => [a.link, a]));
  const articles = new Map();
  const titles = new Set();
  // The same story under two addresses is published once.
  const add = article => {
    const key = article.title.toLowerCase().replace(/[^a-z0-9]/g, '');
    if (titles.has(key)) return;
    titles.add(key);
    articles.set(article.link, article);
  };
  const stats = { reused: 0, fetched: 0 };
  const report = {};

  for (const source of SOURCES) {
    const counts = {};
    try {
      const results = await collect(source, archived, stats);
      for (const r of results) {
        if (typeof r === 'string') { counts[r.split(':')[0]] = (counts[r.split(':')[0]] || 0) + 1; if (process.env.NEWS_DEBUG && r.includes(':')) console.warn(`[${source.id}] ${r}`); continue; }
        counts.published = (counts.published || 0) + 1;
        add(r);
      }
    } catch (err) {
      counts.source_error = err.message;
    }
    report[source.name] = counts;
  }

  // Keep archived articles whose source was unreachable this run, if they still pass the rules.
  for (const old of archived.values()) {
    if (articles.has(old.link)) continue;
    const source = SOURCES.find(s => s.id === old.sourceId);
    if (!source) continue;
    const r = finalize(old, source);
    if (typeof r !== 'string') add(r);
  }

  const list = [...articles.values()].sort((a, b) => Date.parse(b.pubDate) - Date.parse(a.pubDate));
  console.table(report);
  const bySport = {};
  for (const a of list) bySport[a.sport] = (bySport[a.sport] || 0) + 1;
  console.log('By sport:', bySport);
  console.log(`Pages fetched: ${stats.fetched}, reused from archive: ${stats.reused}, published: ${list.length}`);

  if (!list.length) {
    console.error('No articles passed the rules; keeping the previous news.json.');
    process.exitCode = 1;
    return;
  }
  const pending = `${OUT}.pending`;
  fs.writeFileSync(pending, JSON.stringify(list, null, 2), 'utf8');
  fs.renameSync(pending, OUT);
  console.log(`Wrote ${list.length} articles to ${OUT}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
