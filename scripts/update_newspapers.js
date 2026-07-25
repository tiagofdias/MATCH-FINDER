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

export const NEWSPAPERS = [
  // ─── Portugal ───
  { slug: 'a-bola',             name: 'A Bola',               fpSlug: 'a-bola',             country: 'PT', category: 'desporto' },
  { slug: 'record',             name: 'Record',               fpSlug: 'record-pt',          country: 'PT', category: 'desporto' },
  { slug: 'o-jogo',             name: 'O Jogo',               fpSlug: 'o-jogo',             country: 'PT', category: 'desporto' },
  { slug: 'correio-da-manha',   name: 'Correio da Manhã',     fpSlug: 'correio-da-manha',   country: 'PT', category: 'geral' },
  { slug: 'jornal-de-noticias', name: 'Jornal de Notícias',   fpSlug: 'jornal-de-noticias', country: 'PT', category: 'geral' },
  { slug: 'publico',            name: 'Público',              fpSlug: 'publico',            country: 'PT', category: 'geral' },
  { slug: 'diario-de-noticias', name: 'Diário de Notícias',   fpSlug: 'diario-de-noticias', country: 'PT', category: 'geral' },
  { slug: 'expresso',           name: 'Expresso',             fpSlug: 'expresso-pt',        country: 'PT', category: 'geral' },
  { slug: 'nascer-do-sol',      name: 'Nascer do Sol',        fpSlug: 'nascer-do-sol',      country: 'PT', category: 'geral' },
  { slug: 'o-jornal-economico', name: 'O Jornal Económico', fpSlug: 'o-jornal-economico',country: 'PT', category: 'economia' },

  // ─── Espanha ───
  { slug: 'marca',                      name: 'Marca',                    fpSlug: 'marca',                      country: 'ES', category: 'desporto' },
  { slug: 'as',                         name: 'AS',                       fpSlug: 'as',                         country: 'ES', category: 'desporto' },
  { slug: 'mundo-deportivo',            name: 'Mundo Deportivo',          fpSlug: 'mundo-deportivo',            country: 'ES', category: 'desporto' },
  { slug: 'sport',                      name: 'SPORT',                    fpSlug: 'sport-es',                   country: 'ES', category: 'desporto' },
  { slug: 'superdeporte',               name: 'Superdeporte',             fpSlug: 'superdeporte',               country: 'ES', category: 'desporto' },
  { slug: 'l-esportiu',                 name: "L'Esportiu",               fpSlug: 'l-esportiu',                 country: 'ES', category: 'desporto' },
  { slug: 'el-pais',                    name: 'El País',                  fpSlug: 'el-pais',                    country: 'ES', category: 'geral' },
  { slug: 'el-mundo',                   name: 'El Mundo',                 fpSlug: 'el-mundo',                   country: 'ES', category: 'geral' },
  { slug: 'abc-es',                     name: 'ABC',                      fpSlug: 'abc-es',                     country: 'ES', category: 'geral' },
  { slug: 'la-vanguardia',              name: 'La Vanguardia',            fpSlug: 'la-vanguardia',              country: 'ES', category: 'geral' },
  { slug: 'el-periodico-de-catalunya',  name: 'El Periódico',             fpSlug: 'el-periodico-de-catalunya',  country: 'ES', category: 'geral' },
  { slug: '20-minutos',                 name: '20 minutos',               fpSlug: '20-minutos',                 country: 'ES', category: 'geral' },
  { slug: 'expansion',                  name: 'Expansión',                fpSlug: 'expansion',                  country: 'ES', category: 'economia' },
  { slug: 'el-economista',              name: 'El Economista',            fpSlug: 'el-economista',              country: 'ES', category: 'economia' },

  // ─── Itália ───
  { slug: 'gazzetta-dello-sport',   name: 'La Gazzetta dello Sport', fpSlug: 'la-gazzetta-dello-sport', country: 'IT', category: 'desporto' },
  { slug: 'corriere-dello-sport',   name: 'Corriere dello Sport',   fpSlug: 'corriere-dello-sport',     country: 'IT', category: 'desporto' },
  { slug: 'tuttosport',             name: 'Tuttosport',             fpSlug: 'tuttosport',               country: 'IT', category: 'desporto' },
  { slug: 'qs-quotidiano-sportivo', name: 'QS Quotidiano Sportivo', fpSlug: 'qs-quotidiano-sportivo', country: 'IT', category: 'desporto' },
  { slug: 'il-romanista',           name: 'Il Romanista',           fpSlug: 'il-romanista',             country: 'IT', category: 'desporto' },

  // ─── França ───
  { slug: 'l-equipe',           name: "L'Équipe",           fpSlug: 'l-equipe',           country: 'FR', category: 'desporto' },
  { slug: 'la-voix-des-sports', name: 'La Voix des Sports', fpSlug: 'la-voix-des-sports', country: 'FR', category: 'desporto' },
  { slug: 'le-monde',           name: 'Le Monde',           fpSlug: 'le-monde',           country: 'FR', category: 'geral' },
  { slug: 'le-figaro',          name: 'Le Figaro',          fpSlug: 'le-figaro',          country: 'FR', category: 'geral' },
  { slug: 'liberation',         name: 'Libération',         fpSlug: 'liberation',         country: 'FR', category: 'geral' },
  { slug: 'le-parisien',        name: 'Le Parisien',        fpSlug: 'le-parisien',        country: 'FR', category: 'geral' },
  { slug: 'les-echos',          name: 'Les Échos',          fpSlug: 'les-echos',          country: 'FR', category: 'economia' },

  // ─── Reino Unido ───
  { slug: 'morning-star-sport', fpSlug: 'morning-star-sport', name: 'Morning Star Sport', country: 'UK', category: 'desporto' },
  { slug: 'financial-times',    fpSlug: 'financial-times',    name: 'Financial Times',    country: 'UK', category: 'economia' },
  { slug: 'city-am',            fpSlug: 'city-am',            name: 'City A.M.',          country: 'UK', category: 'economia' },

  // ─── Estados Unidos ───
  { slug: 'usa-today-sports',       name: 'USA Today Sports',     fpSlug: 'usa-today-sports',       country: 'US', category: 'desporto' },
  { slug: 'new-york-post-sports',   name: 'NY Post Sports',       fpSlug: 'new-york-post-sports',   country: 'US', category: 'desporto' },
  { slug: 'chicago-tribune-sports', name: 'Chicago Trib. Sports', fpSlug: 'chicago-tribune-sports', country: 'US', category: 'desporto' },
  { slug: 'sports-illustrated',     name: 'Sports Illustrated',   fpSlug: 'sports-illustrated',     country: 'US', category: 'desporto' },
  { slug: 'the-new-york-times',     name: 'The New York Times',   fpSlug: 'the-new-york-times',     country: 'US', category: 'geral' },
  { slug: 'the-washington-post',    name: 'The Washington Post',  fpSlug: 'the-washington-post',    country: 'US', category: 'geral' },
  { slug: 'los-angeles-times',      name: 'Los Angeles Times',    fpSlug: 'los-angeles-times',      country: 'US', category: 'geral' },
  { slug: 'usa-today',              name: 'USA Today',            fpSlug: 'usa-today',              country: 'US', category: 'geral' },
  { slug: 'new-york-post',          name: 'New York Post',        fpSlug: 'new-york-post',          country: 'US', category: 'geral' },

  // ─── Brasil ───
  { slug: 'folha-de-s-paulo',   name: 'Folha de S.Paulo',   fpSlug: 'folha-de-s-paulo',   country: 'BR', category: 'geral' },
  { slug: 'o-globo',            name: 'O Globo',            fpSlug: 'o-globo',            country: 'BR', category: 'geral' },
  { slug: 'o-estado-de-s-paulo', name: 'O Estado de S.Paulo',fpSlug: 'o-estado-de-s-paulo',country: 'BR', category: 'geral' },
  { slug: 'valor-economico',    name: 'Valor Econômico',    fpSlug: 'valor-economico',    country: 'BR', category: 'economia' },

  // ─── Alemanha ───
  { slug: 'sport-bild',                     name: 'Sport Bild',                     fpSlug: 'sport-bild',                     country: 'DE', category: 'desporto' },
  { slug: 'kicker',                         name: 'Kicker',                         fpSlug: 'kicker',                         country: 'DE', category: 'desporto' },
  { slug: 'bild',                           name: 'Bild',                           fpSlug: 'bild',                           country: 'DE', category: 'geral' },
  { slug: 'suddeutsche-zeitung',            name: 'Süddeutsche Zeitung',            fpSlug: 'suddeutsche-zeitung',            country: 'DE', category: 'geral' },
  { slug: 'frankfurter-allgemeine-zeitung', name: 'Frankfurter Allgemeine',        fpSlug: 'frankfurter-allgemeine-zeitung', country: 'DE', category: 'geral' },
  { slug: 'die-welt',                       name: 'Die Welt',                       fpSlug: 'die-welt',                       country: 'DE', category: 'geral' },
  { slug: 'handelsblatt',                   name: 'Handelsblatt',                   fpSlug: 'handelsblatt',                   country: 'DE', category: 'economia' },

  // ─── Argentina ───
  { slug: 'ole-ar',    name: 'Olé',        fpSlug: 'ole-ar',    country: 'AR', category: 'desporto' },
  { slug: 'clarin',    name: 'Clarín',     fpSlug: 'clarin',    country: 'AR', category: 'geral' },
  { slug: 'la-nacion', name: 'La Nación',  fpSlug: 'la-nacion', country: 'AR', category: 'geral' },

  // ─── México ───
  { slug: 'esto',                 name: 'Esto',               fpSlug: 'esto',                 country: 'MX', category: 'desporto' },
  { slug: 'reforma',              name: 'Reforma',            fpSlug: 'reforma',              country: 'MX', category: 'geral' },
  { slug: 'el-universal-mexico',  name: 'El Universal (MX)',  fpSlug: 'el-universal-mexico',  country: 'MX', category: 'geral' },
  { slug: 'milenio',              name: 'Milenio',            fpSlug: 'milenio',              country: 'MX', category: 'geral' },
];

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

  const byDate = {};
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
