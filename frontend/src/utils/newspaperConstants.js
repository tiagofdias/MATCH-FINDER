// Newspaper Country & Category Metadata

export const COUNTRY_META = {
  PT: { namePt: 'Portugal', nameEn: 'Portugal' },
  ES: { namePt: 'Espanha', nameEn: 'Spain' },
  IT: { namePt: 'Itália', nameEn: 'Italy' },
  FR: { namePt: 'França', nameEn: 'France' },
  UK: { namePt: 'Reino Unido', nameEn: 'United Kingdom' },
  US: { namePt: 'Estados Unidos', nameEn: 'United States' },
  BR: { namePt: 'Brasil', nameEn: 'Brazil' },
  DE: { namePt: 'Alemanha', nameEn: 'Germany' },
  AR: { namePt: 'Argentina', nameEn: 'Argentina' },
  MX: { namePt: 'México', nameEn: 'Mexico' },
  CA: { namePt: 'Canadá', nameEn: 'Canada' },
  AU: { namePt: 'Austrália', nameEn: 'Australia' },
  NZ: { namePt: 'Nova Zelândia', nameEn: 'New Zealand' },
  NL: { namePt: 'Países Baixos', nameEn: 'Netherlands' },
  BE: { namePt: 'Bélgica', nameEn: 'Belgium' },
  CH: { namePt: 'Suíça', nameEn: 'Switzerland' },
  SE: { namePt: 'Suécia', nameEn: 'Sweden' },
  NO: { namePt: 'Noruega', nameEn: 'Norway' },
  DK: { namePt: 'Dinamarca', nameEn: 'Denmark' },
  FI: { namePt: 'Finlândia', nameEn: 'Finland' },
  PL: { namePt: 'Polónia', nameEn: 'Poland' },
  GR: { namePt: 'Grécia', nameEn: 'Greece' },
  TR: { namePt: 'Turquia', nameEn: 'Turkey' },
  JP: { namePt: 'Japão', nameEn: 'Japan' },
  KR: { namePt: 'Coreia do Sul', nameEn: 'South Korea' },
  CN: { namePt: 'China', nameEn: 'China' },
  IN: { namePt: 'Índia', nameEn: 'India' },
  ZA: { namePt: 'África do Sul', nameEn: 'South Africa' },
  IE: { namePt: 'Irlanda', nameEn: 'Ireland' },
  AT: { namePt: 'Áustria', nameEn: 'Austria' },
  HR: { namePt: 'Croácia', nameEn: 'Croatia' },
  RO: { namePt: 'Roménia', nameEn: 'Romania' },
  SA: { namePt: 'Arábia Saudita', nameEn: 'Saudi Arabia' },
  AE: { namePt: 'Emirados Árabes', nameEn: 'UAE' },
  QA: { namePt: 'Catar', nameEn: 'Qatar' },
  IL: { namePt: 'Israel', nameEn: 'Israel' },
  KE: { namePt: 'Quénia', nameEn: 'Kenya' },
  NG: { namePt: 'Nigéria', nameEn: 'Nigeria' },
  PH: { namePt: 'Filipinas', nameEn: 'Philippines' },
  MY: { namePt: 'Malásia', nameEn: 'Malaysia' },
  SG: { namePt: 'Singapura', nameEn: 'Singapore' },
  TH: { namePt: 'Tailândia', nameEn: 'Thailand' },
  VN: { namePt: 'Vietname', nameEn: 'Vietnam' },
  ID: { namePt: 'Indonésia', nameEn: 'Indonesia' },
};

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
