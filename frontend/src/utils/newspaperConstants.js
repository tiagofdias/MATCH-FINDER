import catalog from '../data/newspaper_catalog.json';
// Newspaper Country & Category Metadata
import countryData from '../data/country_meta.json';

export const COUNTRY_META = { ...countryData };
for (const paper of catalog) {
  if (COUNTRY_META[paper.country]) continue;
  const code = paper.country === 'UK' ? 'GB' : paper.country;
  COUNTRY_META[paper.country] = {
    namePt: new Intl.DisplayNames(['pt-PT'], { type: 'region' }).of(code),
    nameEn: new Intl.DisplayNames(['en'], { type: 'region' }).of(code),
  };
}

export const SUBCATEGORY_META = {
  desporto: { labelPt: 'Desporto', labelEn: 'Sports' },
  geral: { labelPt: 'Geral', labelEn: 'General' },
  economia: { labelPt: 'Economia', labelEn: 'Economy' },
};

export function getCountryName(code, lang = 'pt') {
  const meta = COUNTRY_META[code];
  if (!meta) return code;
  return lang === 'pt' ? meta.namePt : meta.nameEn;
}

const bySlug = new Map(catalog.map(p => [p.slug, p]));
export function normalizeNewspapers(papers = []) {
  const result = new Map();
  for (const paper of papers) {
    const known = bySlug.get(paper.slug);
    const country = known?.country || (paper.country === 'GB' ? 'UK' : paper.country) || 'unknown';
    // Covers stored before 25 December 2026 have the site's address twice.
    const original_image = paper.original_image?.replace(/^https?:\/\/[^/]+(?=https?:\/\/)/, '');
    const normalized = { ...paper, original_image, country, category: known?.category || paper.category };
    result.set(`${country}:${paper.slug}`, normalized);
  }
  return [...result.values()];
}
