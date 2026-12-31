import { extractCountryListings } from './newspaper_sections.js';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const masterPath = path.resolve(__dirname, '../config/newspapers_master.json');
const MASTER_NEWSPAPERS = JSON.parse(fs.readFileSync(masterPath, 'utf8'));
const catalog = JSON.parse(fs.readFileSync(path.resolve(__dirname, '../frontend/src/data/newspaper_catalog.json'), 'utf8'));
MASTER_NEWSPAPERS.push(...catalog.filter(p => !MASTER_NEWSPAPERS.some(m => m.slug === p.slug)));

const CANONICAL_MAP = {};
for (const n of MASTER_NEWSPAPERS) {
  CANONICAL_MAP[n.slug] = { country: n.country, name: n.name, canonicalSlug: n.slug, category: n.category };
  if (n.fpSlug && n.fpSlug !== n.slug) {
    CANONICAL_MAP[n.fpSlug] = { country: n.country, name: n.name, canonicalSlug: n.slug, category: n.category };
  }
}

const COUNTRY_PAGE_MAP = {
  'portugal-newspapers': { code: 'PT', name: 'Portugal' },
  'spain-newspapers': { code: 'ES', name: 'Spain' },
  'italy-newspapers': { code: 'IT', name: 'Italy' },
  'france-newspapers': { code: 'FR', name: 'France' },
  'uk-newspapers': { code: 'UK', name: 'United Kingdom' },
  'us-newspapers': { code: 'US', name: 'United States' },
  'brazil-newspapers': { code: 'BR', name: 'Brazil' },
  'germany-newspapers': { code: 'DE', name: 'Germany' },
  'argentina-newspapers': { code: 'AR', name: 'Argentina' },
  'mexico-newspapers': { code: 'MX', name: 'Mexico' },
};

const headers = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9,pt;q=0.8',
};

function formatTitleFromSlug(slug) {
  return slug
    .replace(/-(pt|es|ar|mx|de|fr|it|uk|us)$/, '')
    .split('-')
    .map(w => w.charAt(0).toUpperCase() + w.slice(1))
    .join(' ');
}

function detectCategory(slug, title) {
  const lower = (slug + ' ' + title).toLowerCase();
  if (lower.includes('sport') || lower.includes('bola') || lower.includes('record') || lower.includes('jogo') || lower.includes('marca') || lower.includes('as-') || lower.includes('equipe') || lower.includes('gazzetta') || lower.includes('tutto') || lower.includes('kicker') || lower.includes('ole')) {
    return 'desporto';
  }
  if (lower.includes('financial') || lower.includes('econom') || lower.includes('business') || lower.includes('trade') || lower.includes('commerce') || lower.includes('ft-') || lower.includes('handelsblatt') || lower.includes('expansion')) {
    return 'economia';
  }
  return 'geral';
}

async function scrapeAll() {
  console.log('╔══════════════════════════════════════════════════════╗');
  console.log('║ Section-Aware Global Newspaper Crawler & Categorizer  ║');
  console.log('╚══════════════════════════════════════════════════════╝');

  const publicPath = path.resolve(__dirname, '../frontend/public/newspapers.json');

  let byDate = {};
  if (fs.existsSync(publicPath)) {
    try {
      byDate = JSON.parse(fs.readFileSync(publicPath, 'utf-8'));
    } catch (e) {
      byDate = {};
    }
  }
  const discovered = new Map();

  const parsePageSections = (html) => {
    for (const { slug: rawSlug, country: code } of extractCountryListings(html)) {
      const canon = CANONICAL_MAP[rawSlug];
      const country = code || canon?.country;
      if (!country) continue;
      const slug = canon?.canonicalSlug || rawSlug;
      const previous = discovered.get(slug);
      // A category section may repeat a paper; country headings have authority.
      if (previous && !code) continue;
      discovered.set(slug, { fpSlug: rawSlug, slug, country,
        category: canon?.category || detectCategory(rawSlug, rawSlug) });
    }
  };

  const targetPages = ['world-newspapers', 'newspaper-list', ...Object.keys(COUNTRY_PAGE_MAP)];
  for (const page of targetPages) {
    try {
      const res = await fetch(`https://www.frontpages.com/${page}/`, { headers });
      if (!res.ok) continue;
      const html = await res.text();
      parsePageSections(html);
    } catch (e) {}
  }

  // Guarantee every configured paper, including sports-only sections.
  for (const ptSlug of Object.keys(CANONICAL_MAP)) {
    const canon = CANONICAL_MAP[ptSlug];
    if (canon && !discovered.has(canon.canonicalSlug)) {
      discovered.set(canon.canonicalSlug, {
        fpSlug: ptSlug,
        slug: canon.canonicalSlug,
        country: canon.country,
        category: canon.category,
      });
    }
  }

  console.log(`  ✔ Discovered ${discovered.size} total unique canonical newspapers with accurate countries!\n`);

  const saveIncremental = () => {
    const sortedByDate = {};
    // Keep two weeks of covers: enough for the day picker, without unbounded growth.
    const cutoff = new Date(Date.now() - 14 * 86400000).toISOString().slice(0, 10);
    const sortedDates = Object.keys(byDate).filter(d => d >= cutoff).sort((a, b) => b.localeCompare(a));
    for (const d of sortedDates) {
      const uniqueDayList = [];
      const seenDaySlugs = new Set();
      const seenDayNames = new Set();

      for (const paper of byDate[d]) {
        const metadata = discovered.get(paper.slug) || CANONICAL_MAP[paper.slug];
        if (metadata) paper.country = metadata.country;

        const normName = `${paper.country}:${paper.name.toLowerCase().trim()}`;
        if (!seenDaySlugs.has(paper.slug) && !seenDayNames.has(normName)) {
          seenDaySlugs.add(paper.slug);
          seenDayNames.add(normName);
          uniqueDayList.push(paper);
        }
      }
      sortedByDate[d] = uniqueDayList;
    }
    fs.writeFileSync(publicPath, JSON.stringify(sortedByDate, null, 2), 'utf-8');
  };

  saveIncremental();
  const allList = Array.from(discovered.values());
  const catalogPath = path.resolve(__dirname, '../frontend/src/data/newspaper_catalog.json');
  const updatedCatalog = new Map(catalog.map(p => [p.slug, p]));
  for (const paper of allList) {
    const previous = updatedCatalog.get(paper.slug);
    updatedCatalog.set(paper.slug, { ...previous, slug: paper.slug,
      name: CANONICAL_MAP[paper.slug]?.name || previous?.name || formatTitleFromSlug(paper.slug),
      country: paper.country, category: paper.category });
  }
  fs.writeFileSync(catalogPath, JSON.stringify([...updatedCatalog.values()], null, 2) + '\n');

  if (process.argv.includes('--classify-only')) {
    console.log('Reclassified archive without fetching covers.');
    return;
  }
  let successCount = 0;
  let failCount = 0;

  const BATCH_SIZE = 25;
  for (let i = 0; i < allList.length; i += BATCH_SIZE) {
    const batch = allList.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map(async (paper) => {
        const url = `https://www.frontpages.com/${paper.fpSlug}/`;
        try {
          const res = await fetch(url, { headers });
          if (!res.ok) return null;
          const html = await res.text();

          let fullResUrl = null;
          const b64Match = html.match(/atob\(\x27([^\x27]+)\x27\)/i) || html.match(/atob\("([^"]+)"\)/i);
          if (b64Match) {
            try {
              const decodedPath = Buffer.from(b64Match[1], 'base64').toString('utf8');
              fullResUrl = new URL(decodedPath, 'https://www.frontpages.com').href;
            } catch (e) {}
          }

          const ogImageMatch = html.match(/<meta\s+property="og:image"\s+content="([^"]+)"/i);
          let previewUrl = null;
          if (ogImageMatch) {
            previewUrl = ogImageMatch[1].replace('/g/', '/t/').replace('/share/', '/t/').replace('.webp.jpg', '.webp');
          }

          const finalOriginalImage = fullResUrl || (previewUrl ? previewUrl.replace('.webp', '@2x.webp') : null);
          const finalPreviewImage = previewUrl || (fullResUrl ? fullResUrl.replace('/g/', '/t/') : null);

          if (!finalPreviewImage) return null;

          const dateMatch = (fullResUrl || finalPreviewImage).match(/\/(\d{4})\/(\d{2})\/(\d{2})\//);
          if (!dateMatch) return null;

          let isoDate = `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}`;
          
          const SATURDAY_PAPERS = new Set([
            'the-national-scotland', 'the-herald-scotland', 'glasgow-times',
            'morning-star-sport', 'morning-star', 'financial-times', 'city-am',
            'expresso', 'expresso-pt', 'nascer-do-sol', 'o-jornal-economico',
            'l-esportiu', 'superdeporte', 'el-economista', 'expansion'
          ]);

          if (SATURDAY_PAPERS.has(paper.slug) || SATURDAY_PAPERS.has(paper.fpSlug)) {
            const dObj = new Date(Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3]));
            if (dObj.getDay() === 0) {
              dObj.setDate(dObj.getDate() - 1);
              const y = dObj.getFullYear();
              const m = String(dObj.getMonth() + 1).padStart(2, '0');
              const d = String(dObj.getDate()).padStart(2, '0');
              isoDate = `${y}-${m}-${d}`;
            }
          }

          const canon = CANONICAL_MAP[paper.fpSlug];
          let name = canon ? canon.name : formatTitleFromSlug(paper.fpSlug);
          if (!canon) {
            const titleMatch = html.match(/<h1[^>]*>([^<]+)<\/h1>/i);
            if (titleMatch) {
              name = titleMatch[1].replace(/\s*-\s*Front Page.*$/i, '').trim();
            }
          }

          return {
            name,
            slug: paper.slug,
            image: finalPreviewImage,
            original_image: finalOriginalImage,
            date: isoDate,
            country: paper.country,
            category: paper.category,
            source: 'frontpages',
          };
        } catch (e) {
          return null;
        }
      })
    );

    for (const result of results) {
      if (result.status === 'fulfilled' && result.value) {
        const cover = result.value;
        if (!byDate[cover.date]) {
          byDate[cover.date] = [];
        }

        const existingIdx = byDate[cover.date].findIndex(c => c.slug === cover.slug || (c.country === cover.country && c.name.toLowerCase() === cover.name.toLowerCase()));
        if (existingIdx >= 0) {
          byDate[cover.date][existingIdx] = cover;
        } else {
          byDate[cover.date].push(cover);
        }
        successCount++;
      } else {
        failCount++;
      }
    }

    saveIncremental();
    console.log(`  Progress: ${Math.min(i + BATCH_SIZE, allList.length)}/${allList.length} processed (${successCount} successful covers saved)`);
    await new Promise(r => setTimeout(r, 100));
  }

  saveIncremental();

  console.log('\n╔══════════════════════════════════════════════════════╗');
  console.log(`║ Complete! ✔ ${successCount} global covers saved, ✖ ${failCount} failed`);
  console.log(`║ Output: ${publicPath}`);
  console.log('╚══════════════════════════════════════════════════════╝');
}

scrapeAll();
