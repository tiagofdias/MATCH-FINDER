import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { fetchLiveModeTV } from './fetch_livemode.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ─────────────────────────────────────────────────────────────
// Master Newspaper Definitions
// Unique, clean, watermark-free high-res covers from FrontPages
// ─────────────────────────────────────────────────────────────

const masterPath = path.resolve(__dirname, '../config/newspapers_master.json');
export const NEWSPAPERS = JSON.parse(fs.readFileSync(masterPath, 'utf8'));

const headers = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  'Accept': 'text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8',
  'Accept-Language': 'en-US,en;q=0.9,pt;q=0.8',
};

async function fetchFpCover(newspaper) {
  const url = `https://www.frontpages.com/${newspaper.fpSlug}/`;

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

    if (SATURDAY_PAPERS.has(newspaper.slug) || SATURDAY_PAPERS.has(newspaper.fpSlug)) {
      const dObj = new Date(Number(dateMatch[1]), Number(dateMatch[2]) - 1, Number(dateMatch[3]));
      if (dObj.getDay() === 0) {
        dObj.setDate(dObj.getDate() - 1);
        const y = dObj.getFullYear();
        const m = String(dObj.getMonth() + 1).padStart(2, '0');
        const d = String(dObj.getDate()).padStart(2, '0');
        isoDate = `${y}-${m}-${d}`;
      }
    }

    return {
      name: newspaper.name,
      slug: newspaper.slug,
      image: finalPreviewImage,
      original_image: finalOriginalImage,
      date: isoDate,
      country: newspaper.country,
      category: newspaper.category,
      source: 'frontpages',
    };
  } catch (err) {
    console.error(`  ✖ Error fetching FP ${newspaper.name}:`, err.message);
    return null;
  }
}

async function scrape() {
  console.log('╔══════════════════════════════════════════════════════╗');
  console.log('║ Scraping Unique Watermark-Free High-Res Newspapers   ║');
  console.log('╚══════════════════════════════════════════════════════╝');
  console.log(`  ${NEWSPAPERS.length} newspapers configured across 11 countries\n`);

  const publicPath = path.resolve(__dirname, '../frontend/public/newspapers.json');

  let byDate = {};
  if (fs.existsSync(publicPath)) {
    try {
      byDate = JSON.parse(fs.readFileSync(publicPath, 'utf-8'));
    } catch (e) {
      byDate = {};
    }
  }
  let successCount = 0;
  let failCount = 0;

  const BATCH_SIZE = 6;
  for (let i = 0; i < NEWSPAPERS.length; i += BATCH_SIZE) {
    const batch = NEWSPAPERS.slice(i, i + BATCH_SIZE);
    const results = await Promise.allSettled(
      batch.map(async (newspaper) => {
        const cover = await fetchFpCover(newspaper);
        if (cover) {
          console.log(`  ✔ [${cover.country}] ${cover.name} (${cover.slug}) — ${cover.date}`);
        } else {
          console.error(`  ✖ [${newspaper.country}] FAILED: ${newspaper.name} (${newspaper.fpSlug})`);
        }
        return cover;
      })
    );

    for (const result of results) {
      if (result.status === 'fulfilled' && result.value) {
        const cover = result.value;

        if (!byDate[cover.date]) {
          byDate[cover.date] = [];
        }

        const existingIdx = byDate[cover.date].findIndex(c => c.slug === cover.slug);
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

    if (i + BATCH_SIZE < NEWSPAPERS.length) {
      await new Promise(r => setTimeout(r, 250));
    }
  }

  const sortedByDate = {};
  const sortedDates = Object.keys(byDate).sort((a, b) => b.localeCompare(a));
  for (const d of sortedDates) {
    sortedByDate[d] = byDate[d];
  }

  fs.writeFileSync(publicPath, JSON.stringify(sortedByDate, null, 2), 'utf-8');

  console.log('\n╔══════════════════════════════════════════════════════╗');
  console.log(`║ Done! ✔ ${successCount} unique covers updated, ✖ ${failCount} failed`);
  console.log(`║ Latest date: ${sortedDates[0] || 'N/A'}`);
  console.log(`║ Output: ${publicPath}`);
  console.log('╚══════════════════════════════════════════════════════╝');

  await fetchLiveModeTV();
}

scrape();
