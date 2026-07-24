import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const CATEGORIES = [
  { id: 'desporto', labelPt: 'Desporto', labelEn: 'Sports', icon: '🏆', url: 'https://sapo.pt/noticias/jornais/desporto' },
  { id: 'nacional', labelPt: 'Nacional', labelEn: 'National', icon: '📰', url: 'https://sapo.pt/noticias/jornais/nacional' },
  { id: 'economia', labelPt: 'Economia', labelEn: 'Economy', icon: '📈', url: 'https://sapo.pt/noticias/jornais/economia' },
  { id: 'revistas', labelPt: 'Revistas', labelEn: 'Magazines', icon: '📖', url: 'https://sapo.pt/noticias/jornais/revistas' },
  { id: 'internacional', labelPt: 'Internacional', labelEn: 'International', icon: '🌍', url: 'https://sapo.pt/noticias/jornais/internacional' },
  { id: 'local', labelPt: 'Local', labelEn: 'Regional', icon: '📍', url: 'https://sapo.pt/noticias/jornais/local' },
];

const headers = {
  'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36'
};

function slugify(name, routeOrBlock = '') {
  if (!name) return '';
  const raw = name.trim();

  // Distinguish Mexican Récord (accented é or id 1845) from Portuguese Record (id 4139)
  if (raw === 'Récord' || routeOrBlock.includes('record-1845') || routeOrBlock.includes('record-mexico')) {
    return 'record-mexico';
  }
  if (raw === 'Record' || routeOrBlock.includes('record-4139')) {
    return 'record';
  }

  return raw
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

async function scrape() {
  console.log('Scraping SAPO front pages for all newspaper categories...');

  const publicPath = path.resolve(__dirname, '../frontend/public/newspapers.json');
  let existingData = {};
  if (fs.existsSync(publicPath)) {
    try {
      existingData = JSON.parse(fs.readFileSync(publicPath, 'utf-8'));
    } catch (e) {
      console.warn('Could not parse existing newspapers.json:', e);
    }
  }

  const newByDate = { ...existingData };

  for (const cat of CATEGORIES) {
    try {
      console.log(`Scraping category: ${cat.labelPt} (${cat.url})`);
      const res = await fetch(cat.url, { headers });
      if (!res.ok) {
        console.warn(`Failed to fetch ${cat.labelPt}: ${res.status}`);
        continue;
      }
      const html = await res.text();

      // Extract article blocks
      // Format: <article class="article-newspaper"...> ... <a class="trigger" href="..." ... data-title="..." data-date="..."> ... <h3...>Name</h3> <p>DD/MM/YYYY</p> </article>
      const articleRegex = /<article[^>]*class="article-newspaper"[^>]*>([\s\S]*?)<\/article>/gi;
      let match;
      let count = 0;

      while ((match = articleRegex.exec(html)) !== null) {
        const block = match[1];

        // Extract title
        let name = '';
        const titleAttrMatch = /data-title="([^"]+)"/i.exec(block);
        const headingMatch = /<h3[^>]*>[\s\S]*?<a[^>]*>([^<]+)<\/a>[\s\S]*?<\/h3>/i.exec(block);
        const headingPlainMatch = /<h3[^>]*>([^<]+)<\/h3>/i.exec(block);

        if (titleAttrMatch) {
          name = titleAttrMatch[1].trim();
        } else if (headingMatch) {
          name = headingMatch[1].trim();
        } else if (headingPlainMatch) {
          name = headingPlainMatch[1].trim();
        }

        // Extract date
        let dateStr = '';
        const dateAttrMatch = /data-date="([^"]+)"/i.exec(block);
        const pDateMatch = /<p>(\d{2}\/\d{2}\/\d{4})<\/p>/i.exec(block);

        if (dateAttrMatch) {
          dateStr = dateAttrMatch[1].trim();
        } else if (pDateMatch) {
          dateStr = pDateMatch[1].trim();
        }

        // Extract image URL
        let picUrl = '';
        const hrefMatch = /href="([^"]+)"/i.exec(block);
        const imgMatch = /<img[^>]+src="([^"]+)"/i.exec(block);

        if (hrefMatch && hrefMatch[1].includes('pic=')) {
          picUrl = hrefMatch[1];
        } else if (imgMatch) {
          picUrl = imgMatch[1];
        } else if (hrefMatch) {
          picUrl = hrefMatch[1];
        }

        if (picUrl.includes('pic=')) {
          try {
            const urlObj = new URL(picUrl, 'https://sapo.pt');
            const p = urlObj.searchParams.get('pic');
            if (p) picUrl = p;
          } catch (e) {}
        }

        if (picUrl.startsWith('http://')) {
          picUrl = picUrl.replace('http://', 'https://');
        }

        if (!name || !dateStr || !picUrl) continue;

        const dParts = dateStr.split('/');
        if (dParts.length !== 3) continue;
        const isoDate = `${dParts[2]}-${dParts[1]}-${dParts[0]}`;
        const slug = slugify(name, block);
        const thumbUrl = `https://thumbs.web.sapo.io/?pic=${encodeURIComponent(picUrl)}&W=400&delay_optim=1&webp=1`;

        if (!newByDate[isoDate]) {
          newByDate[isoDate] = [];
        }

        const coverObj = {
          name,
          slug,
          image: thumbUrl,
          original_image: picUrl,
          date: isoDate,
          category: cat.id
        };

        const existingIdx = newByDate[isoDate].findIndex(c => c.slug === slug);
        if (existingIdx >= 0) {
          newByDate[isoDate][existingIdx] = coverObj;
        } else {
          newByDate[isoDate].push(coverObj);
        }
        count++;
      }
      console.log(`Scraped ${count} covers for ${cat.labelPt}`);
    } catch (err) {
      console.error(`Error scraping category ${cat.labelPt}:`, err);
    }
  }

  // Sort date keys descending
  const sortedByDate = {};
  const sortedDates = Object.keys(newByDate).sort((a, b) => b.localeCompare(a));
  for (const d of sortedDates) {
    sortedByDate[d] = newByDate[d];
  }

  fs.writeFileSync(publicPath, JSON.stringify(sortedByDate, null, 2), 'utf-8');
  console.log(`Successfully updated ${publicPath}! Latest date: ${sortedDates[0]}`);
}

scrape();
