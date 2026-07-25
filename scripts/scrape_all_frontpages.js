import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

// ─────────────────────────────────────────────────────────────
// Master Portugal Newspaper Slugs
// ─────────────────────────────────────────────────────────────
const PT_SLUGS = new Set([
  'a-bola',
  'record',
  'record-pt',
  'o-jogo',
  'correio-da-manha',
  'jornal-de-noticias',
  'publico',
  'diario-de-noticias',
  'expresso',
  'expresso-pt',
  'nascer-do-sol',
  'o-jornal-economico',
  'jornal-de-negocios'
]);

// ─────────────────────────────────────────────────────────────
// Explicit Slug -> Country Override Dictionary
// ─────────────────────────────────────────────────────────────
const SLUG_COUNTRY_OVERRIDE = {
  // UK
  'financial-times': 'UK',
  'hull-daily-mail': 'UK',
  'burton-mail': 'UK',
  'leicester-mercury': 'UK',
  'derby-telegraph': 'UK',
  'the-journal-newcastle': 'UK',
  'oxford-mail': 'UK',
  'birmingham-mail': 'UK',
  'cambridge-news': 'UK',
  'liverpool-echo': 'UK',
  'manchester-evening-news': 'UK',
  'bristol-post': 'UK',
  'morning-star': 'UK',
  'morning-star-sport': 'UK',
  'the-national-scotland': 'UK',
  'the-herald-scotland': 'UK',
  'the-herald-sport-scotland': 'UK',
  'glasgow-times': 'UK',
  'sunday-mail': 'UK',
  'western-mail-wales': 'UK',
  'city-am': 'UK',
  'the-irish-news': 'UK',

  // Italy
  'l-osservatore-romano': 'IT',

  // Portugal
  'a-bola': 'PT',
  'record': 'PT',
  'record-pt': 'PT',
  'o-jogo': 'PT',
  'correio-da-manha': 'PT',
  'jornal-de-noticias': 'PT',
  'publico': 'PT',
  'diario-de-noticias': 'PT',
  'expresso': 'PT',
  'expresso-pt': 'PT',
  'nascer-do-sol': 'PT',
  'o-jornal-economico': 'PT',
  'jornal-de-negocios': 'PT',

  // Real US Papers
  'usa-today': 'US',
  'the-new-york-times': 'US',
  'los-angeles-times': 'US',
  'the-washington-post': 'US',
  'new-york-post': 'US',
  'newsday': 'US',
  'the-boston-globe': 'US',
  'the-arizona-republic': 'US',
  'houston-chronicle': 'US',
  'san-francisco-chronicle': 'US',
  'the-mercury-news': 'US',
  'new-york-daily-news': 'US',
  'chicago-tribune': 'US',
  'star-tribune': 'US',
  'the-dallas-morning-news': 'US',
  'chicago-sun-times': 'US',
  'the-philadelphia-inquirer': 'US',
  'the-oklahoman': 'US',
  'milwaukee-journal-sentinel': 'US',
  'the-palm-beach-post': 'US',
  'the-columbus-dispatch': 'US',
  'austin-american-statesman': 'US',
  'las-vegas-review-journal': 'US',
  'the-commercial-appeal': 'US',
  'la-opinion': 'US',
  'east-bay-times': 'US',
  'detroit-free-press': 'US',
  'the-atlanta-journal-constitution': 'US',
  'el-diario-ny': 'US',
  'the-san-diego-union-tribune': 'US',
  'the-washington-times': 'US',
  'miami-herald': 'US',
  'the-charlotte-observer': 'US',
  'the-kansas-city-star': 'US',
  'the-sacramento-bee': 'US',
  'fort-worth-star-telegram': 'US',
  'el-nuevo-herald': 'US',
  'newsweek': 'US',
  'oakland-tribune': 'US',
  'the-new-yorker': 'US',
  'time': 'US',
  'new-york-magazine': 'US',
  'vanity-fair': 'US',
  'rolling-stone-usa': 'US',
  'the-atlantic': 'US',
  'forbes': 'US',
  'sports-illustrated': 'US',
  'usa-today-sports': 'US',
  'the-washington-post-sports': 'US',
  'new-york-daily-news-sports': 'US',
  'new-york-post-sports': 'US',
  'chicago-tribune-sports': 'US',
};

const COUNTRY_PAGE_MAP = {
  'portugal-newspapers': { code: 'PT', namePt: 'Portugal', nameEn: 'Portugal' },
  'spain-newspapers': { code: 'ES', namePt: 'Espanha', nameEn: 'Spain' },
  'italy-newspapers': { code: 'IT', namePt: 'Itália', nameEn: 'Italy' },
  'france-newspapers': { code: 'FR', namePt: 'França', nameEn: 'France' },
  'uk-newspapers': { code: 'UK', namePt: 'Reino Unido', nameEn: 'United Kingdom' },
  'us-newspapers': { code: 'US', namePt: 'Estados Unidos', nameEn: 'United States' },
  'brazil-newspapers': { code: 'BR', namePt: 'Brasil', nameEn: 'Brazil' },
  'germany-newspapers': { code: 'DE', namePt: 'Alemanha', nameEn: 'Germany' },
  'argentina-newspapers': { code: 'AR', namePt: 'Argentina', nameEn: 'Argentina' },
  'mexico-newspapers': { code: 'MX', namePt: 'México', nameEn: 'Mexico' },
  'canada-newspapers': { code: 'CA', namePt: 'Canadá', nameEn: 'Canada' },
  'australia-newspapers': { code: 'AU', namePt: 'Austrália', nameEn: 'Australia' },
  'new-zealand-newspapers': { code: 'NZ', namePt: 'Nova Zelândia', nameEn: 'New Zealand' },
  'netherlands-newspapers': { code: 'NL', namePt: 'Países Baixos', nameEn: 'Netherlands' },
  'belgium-newspapers': { code: 'BE', namePt: 'Bélgica', nameEn: 'Belgium' },
  'switzerland-newspapers': { code: 'CH', namePt: 'Suíça', nameEn: 'Switzerland' },
  'sweden-newspapers': { code: 'SE', namePt: 'Suécia', nameEn: 'Sweden' },
  'norway-newspapers': { code: 'NO', namePt: 'Noruega', nameEn: 'Norway' },
  'denmark-newspapers': { code: 'DK', namePt: 'Dinamarca', nameEn: 'Denmark' },
  'finland-newspapers': { code: 'FI', namePt: 'Finlândia', nameEn: 'Finland' },
  'poland-newspapers': { code: 'PL', namePt: 'Polónia', nameEn: 'Poland' },
  'greece-newspapers': { code: 'GR', namePt: 'Grécia', nameEn: 'Greece' },
  'turkey-newspapers': { code: 'TR', namePt: 'Turquia', nameEn: 'Turkey' },
  'japan-newspapers': { code: 'JP', namePt: 'Japão', nameEn: 'Japan' },
  'south-korea-newspapers': { code: 'KR', namePt: 'Coreia do Sul', nameEn: 'South Korea' },
  'china-newspapers': { code: 'CN', namePt: 'China', nameEn: 'China' },
  'india-newspapers': { code: 'IN', namePt: 'Índia', nameEn: 'India' },
  'south-africa-newspapers': { code: 'ZA', namePt: 'África do Sul', nameEn: 'South Africa' },
  'ireland-newspapers': { code: 'IE', namePt: 'Irlanda', nameEn: 'Ireland' },
  'austria-newspapers': { code: 'AT', namePt: 'Áustria', nameEn: 'Austria' },
  'croatia-newspapers': { code: 'HR', namePt: 'Croácia', nameEn: 'Croatia' },
  'romania-newspapers': { code: 'RO', namePt: 'Roménia', nameEn: 'Romania' },
  'saudi-arabia-newspapers': { code: 'SA', namePt: 'Arábia Saudita', nameEn: 'Saudi Arabia' },
  'uae-newspapers': { code: 'AE', namePt: 'Emirados Árabes', nameEn: 'UAE' },
  'qatar-newspapers': { code: 'QA', namePt: 'Catar', nameEn: 'Qatar' },
  'israel-newspapers': { code: 'IL', namePt: 'Israel', nameEn: 'Israel' },
  'kenya-newspapers': { code: 'KE', namePt: 'Quénia', nameEn: 'Kenya' },
  'nigeria-newspapers': { code: 'NG', namePt: 'Nigéria', nameEn: 'Nigeria' },
  'philippines-newspapers': { code: 'PH', namePt: 'Filipinas', nameEn: 'Philippines' },
  'malaysia-newspapers': { code: 'MY', namePt: 'Malásia', nameEn: 'Malaysia' },
  'singapore-newspapers': { code: 'SG', namePt: 'Singapura', nameEn: 'Singapore' },
  'thailand-newspapers': { code: 'TH', namePt: 'Tailândia', nameEn: 'Thailand' },
  'vietnam-newspapers': { code: 'VN', namePt: 'Vietname', nameEn: 'Vietnam' },
  'indonesia-newspapers': { code: 'ID', namePt: 'Indonésia', nameEn: 'Indonesia' },
};

const CANONICAL_MAP = {
  // Portugal
  'a-bola': { country: 'PT', name: 'A Bola', canonicalSlug: 'a-bola', category: 'desporto' },
  'record': { country: 'PT', name: 'Record', canonicalSlug: 'record', category: 'desporto' },
  'record-pt': { country: 'PT', name: 'Record', canonicalSlug: 'record', category: 'desporto' },
  'o-jogo': { country: 'PT', name: 'O Jogo', canonicalSlug: 'o-jogo', category: 'desporto' },
  'correio-da-manha': { country: 'PT', name: 'Correio da Manhã', canonicalSlug: 'correio-da-manha', category: 'geral' },
  'jornal-de-noticias': { country: 'PT', name: 'Jornal de Notícias', canonicalSlug: 'jornal-de-noticias', category: 'geral' },
  'publico': { country: 'PT', name: 'Público', canonicalSlug: 'publico', category: 'geral' },
  'diario-de-noticias': { country: 'PT', name: 'Diário de Notícias', canonicalSlug: 'diario-de-noticias', category: 'geral' },
  'expresso': { country: 'PT', name: 'Expresso', canonicalSlug: 'expresso', category: 'geral' },
  'expresso-pt': { country: 'PT', name: 'Expresso', canonicalSlug: 'expresso', category: 'geral' },
  'nascer-do-sol': { country: 'PT', name: 'Nascer do Sol', canonicalSlug: 'nascer-do-sol', category: 'geral' },
  'o-jornal-economico': { country: 'PT', name: 'O Jornal Económico', canonicalSlug: 'o-jornal-economico', category: 'economia' },
  'jornal-de-negocios': { country: 'PT', name: 'Jornal de Negócios', canonicalSlug: 'jornal-de-negocios', category: 'economia' },

  // Espana
  'marca': { country: 'ES', name: 'Marca', canonicalSlug: 'marca', category: 'desporto' },
  'as': { country: 'ES', name: 'AS', canonicalSlug: 'as', category: 'desporto' },
  'mundo-deportivo': { country: 'ES', name: 'Mundo Deportivo', canonicalSlug: 'mundo-deportivo', category: 'desporto' },
  'sport-es': { country: 'ES', name: 'SPORT', canonicalSlug: 'sport', category: 'desporto' },
  'sport': { country: 'ES', name: 'SPORT', canonicalSlug: 'sport', category: 'desporto' },
  'superdeporte': { country: 'ES', name: 'Superdeporte', canonicalSlug: 'superdeporte', category: 'desporto' },
  'l-esportiu': { country: 'ES', name: "L'Esportiu", canonicalSlug: 'l-esportiu', category: 'desporto' },

  // Italia
  'la-gazzetta-dello-sport': { country: 'IT', name: 'La Gazzetta dello Sport', canonicalSlug: 'la-gazzetta-dello-sport', category: 'desporto' },
  'corriere-dello-sport': { country: 'IT', name: 'Corriere dello Sport', canonicalSlug: 'corriere-dello-sport', category: 'desporto' },
  'tuttosport': { country: 'IT', name: 'Tuttosport', canonicalSlug: 'tuttosport', category: 'desporto' },

  // France
  'l-equipe': { country: 'FR', name: "L'Équipe", canonicalSlug: 'l-equipe', category: 'desporto' },

  // Argentina
  'ole-ar': { country: 'AR', name: 'Olé', canonicalSlug: 'ole-ar', category: 'desporto' },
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

  const byDate = {};
  const discovered = new Map();

  const parsePageSections = (html, defaultCountryCode = null) => {
    const chunks = html.split(/<a[^>]+href=\x22\/([a-z-]+-newspapers)\/\x22[^>]*>/gi);
    for (let i = 1; i < chunks.length; i += 2) {
      const countryPageSlug = chunks[i];
      const countryMeta = COUNTRY_PAGE_MAP[countryPageSlug];
      const countryCode = countryMeta ? countryMeta.code : defaultCountryCode;

      const sectionHtml = chunks[i + 1] || '';
      const thumbs = sectionHtml.match(/href=\x22\/([^\x22\/]+)\/\x22[^>]*class=\x22[^\x22]*thumb[^\x22]*\x22/gi) || [];

      for (const t of thumbs) {
        const slugMatch = t.match(/href=\x22\/([^\x22\/]+)\/\x22/);
        if (!slugMatch) continue;
        const rawSlug = slugMatch[1];
        if (rawSlug.endsWith('-newspapers') || rawSlug === 'newspaper-list' || rawSlug === 'world-newspapers') continue;

        const canon = CANONICAL_MAP[rawSlug];
        const finalSlug = canon ? canon.canonicalSlug : rawSlug;

        let finalCountry = SLUG_COUNTRY_OVERRIDE[rawSlug] || SLUG_COUNTRY_OVERRIDE[finalSlug] || (canon ? canon.country : countryCode);

        // Never fallback to US for unmapped papers!
        if (!finalCountry) continue;

        const finalCategory = canon ? canon.category : detectCategory(rawSlug, rawSlug);

        if (!discovered.has(finalSlug) && finalCountry) {
          discovered.set(finalSlug, {
            fpSlug: rawSlug,
            slug: finalSlug,
            country: finalCountry,
            category: finalCategory,
          });
        }
      }
    }
  };

  const targetPages = ['world-newspapers', 'newspaper-list', ...Object.keys(COUNTRY_PAGE_MAP)];
  for (const page of targetPages) {
    try {
      const res = await fetch(`https://www.frontpages.com/${page}/`, { headers });
      if (!res.ok) continue;
      const html = await res.text();
      const defaultCountry = COUNTRY_PAGE_MAP[page] ? COUNTRY_PAGE_MAP[page].code : null;
      parsePageSections(html, defaultCountry);
    } catch (e) {}
  }

  // Guarantee Portuguese papers
  for (const ptSlug of PT_SLUGS) {
    const canon = CANONICAL_MAP[ptSlug];
    if (canon && !discovered.has(canon.canonicalSlug)) {
      discovered.set(canon.canonicalSlug, {
        fpSlug: ptSlug,
        slug: canon.canonicalSlug,
        country: 'PT',
        category: canon.category,
      });
    }
  }

  console.log(`  ✔ Discovered ${discovered.size} total unique canonical newspapers with accurate countries!\n`);

  const saveIncremental = () => {
    const sortedByDate = {};
    const sortedDates = Object.keys(byDate).sort((a, b) => b.localeCompare(a));
    for (const d of sortedDates) {
      const uniqueDayList = [];
      const seenDaySlugs = new Set();
      const seenDayNames = new Set();

      for (const paper of byDate[d]) {
        if (paper.country === 'PT' && !PT_SLUGS.has(paper.slug)) {
          continue;
        }

        const normName = paper.name.toLowerCase().trim();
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

  const allList = Array.from(discovered.values());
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
              fullResUrl = `https://www.frontpages.com${decodedPath}`;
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

          const isoDate = `${dateMatch[1]}-${dateMatch[2]}-${dateMatch[3]}`;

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

        const existingIdx = byDate[cover.date].findIndex(c => c.slug === cover.slug || c.name.toLowerCase() === cover.name.toLowerCase());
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
