/**
 * Channel helpers — variant, brand colour, live URL, and free-to-air check.
 */

const VARIANTS = {
  'SPORT TV': 'sporttv',
  'SPORT TV1': 'sporttv',
  'SPORT TV2': 'sporttv',
  'SPORT TV3': 'sporttv',
  'SPORT TV4': 'sporttv',
  'SPORT TV5': 'sporttv',
  'SPORT TV6': 'sporttv',
  'SPORT TV+': 'sporttv',
  'RTP 1': 'rtp',
  'RTP 2': 'rtp',
  'RTP 3': 'rtp',
  'RTP1': 'rtp',
  'RTP2': 'rtp',
  'RTP3': 'rtp',
  'SIC': 'sic',
  'TVI': 'tvi',
  'DAZN': 'dazn',
  'DAZN ONLINE': 'dazn',
  'CANAL 11': 'canal11',
  'LIVEMODETV': 'livemode',
  'BTV': 'btv',
  'BENFICA TV': 'btv',
  'V+': 'vplus',
  'V+ TVI': 'vplus',
  'VPLUSTVI': 'vplus',
};

const COLORS = {
  sporttv: '#ff9a4d',
  rtp: '#6ba6ff',
  sic: '#ff7ab8',
  tvi: '#c08bff',
  dazn: '#ffe066',
  canal11: '#4fd08a',
  livemode: '#ff6b6b',
  btv: '#ff5a68',
  vplus: '#4dd6e6',
  default: '#b3c0d4',
};

const PAID = ['BENFICA TV', 'BTV', 'DAZN', 'DAZN ONLINE'];

export function getChannelVariant(ch) {
  const u = ch.toUpperCase().trim();
  if (VARIANTS[u]) return VARIANTS[u];
  for (const [key, variant] of Object.entries(VARIANTS)) {
    if (u.includes(key)) return variant;
  }
  return 'default';
}

/** Returns the accent colour + translucent background for a channel pill. */
export function getChannelMeta(ch) {
  const variant = getChannelVariant(ch);
  const color = COLORS[variant] || COLORS.default;
  return { variant, color, bg: `${color}22` };
}

/** Public web "watch live" link for free-to-air channels (null otherwise). */
export function getChannelUrl(ch) {
  const u = ch.toUpperCase().replace(/\s+/g, '').trim();
  if (u === 'RTP1') return 'https://www.rtp.pt/play/direto/rtp1';
  if (u === 'RTP3') return 'https://www.rtp.pt/play/direto/rtp3';
  if (/^RTP(?:PLAY)?DESPORTO/.test(u)) return 'https://www.youtube.com/@RTPDesporto/streams';
  if (u === 'RTP2') return 'https://www.rtp.pt/play/direto/rtp2';
  if (u === 'SIC') return 'https://sic.pt/direto';
  if (u === 'TVI') return 'https://tviplayer.iol.pt/direto';
  if (u === 'LIVEMODETV') return 'https://livemodetv.pt/';
  return null;
}

/** Whether a channel is free-to-air ("Canal Aberto"), or shows this one game for free. */
export function isChannelCanalAberto(ch, match) {
  if (match?.free_channels?.[ch]) return true;
  const u = ch.toUpperCase().trim();
  if (u === 'SPORT TV+') return true;
  if (u.startsWith('SPORT TV')) return false;
  for (const p of PAID) if (u.includes(p)) return false;
  return true;
}

/** "SPORT TV 1" as people write it: "Sport TV 1". */
export const channelName = ch => ch.trim().replace(/^SPORT TV/i, 'Sport TV');
