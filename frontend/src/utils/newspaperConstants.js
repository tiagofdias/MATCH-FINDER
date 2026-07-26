// Newspaper Country & Category Metadata
import countryData from '../data/country_meta.json';

export const COUNTRY_META = countryData;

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
