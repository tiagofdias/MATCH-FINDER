/**
 * ChannelBadge — Sleek badge with brand styling.
 * If the channel is LivemodeTV, it renders as a clickable link pointing to CazéTV's stream.
 */
import { memo } from 'react';

const VARIANTS = {
  'SPORT TV': 'sporttv',
  'SPORT TV1': 'sporttv',
  'SPORT TV2': 'sporttv',
  'SPORT TV3': 'sporttv',
  'SPORT TV4': 'sporttv',
  'SPORT TV5': 'sporttv',
  'SPORT TV6': 'sporttv',
  'SPORT TV+': 'sporttv',
  'RTP1': 'rtp',
  'RTP2': 'rtp',
  'RTP3': 'rtp',
  'SIC': 'sic',
  'TVI': 'tvi',
  'DAZN': 'dazn',
  'CANAL 11': 'canal11',
  'LIVEMODETV': 'livemode',
  'BTV': 'btv',
  'BENFICA TV': 'btv',
  'V+': 'vplus',
  'V+ TVI': 'vplus',
  'VPLUSTVI': 'vplus',
};

function getVariant(ch) {
  const u = ch.toUpperCase().trim();
  if (VARIANTS[u]) return VARIANTS[u];
  for (const [key, variant] of Object.entries(VARIANTS)) {
    if (u.includes(key)) return variant;
  }
  return 'default';
}

function getChannelUrl(ch) {
  const u = ch.toUpperCase().replace(/\s+/g, '').trim();
  if (u === 'RTP1') return 'https://www.rtp.pt/play/direto/rtp1';
  if (u === 'RTP2') return 'https://www.rtp.pt/play/direto/rtp2';
  if (u === 'SIC') return 'https://sic.pt/direto';
  if (u === 'TVI') return 'https://tviplayer.iol.pt/direto';
  return null;
}

function ChannelBadge({ channel, streamUrl }) {
  const v = getVariant(channel);

  if (v === 'livemode') {
    let url = streamUrl || "https://www.youtube.com/channel/UCrYhacSar0c5Oq_Qdl3SH-g/live";
    const isAndroid = typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent);
    const isYouTube = /youtube\.com|youtu\.be/i.test(url);
    const useIntent = isAndroid && isYouTube;

    if (useIntent) {
      const strippedUrl = url.replace(/^https?:\/\//, '');
      url = `intent://${strippedUrl}#Intent;package=com.google.android.youtube;scheme=https;end;`;
    }

    return (
      <a
        className="channel-badge channel-badge--livemode"
        href={url}
        target={useIntent ? "_self" : "_blank"}
        rel="noopener noreferrer"
        title="Assistir Transmissão em Direto (CazéTV)"
      >
        {channel}
      </a>
    );
  }

  const directUrl = getChannelUrl(channel);
  if (directUrl) {
    return (
      <a
        className={`channel-badge channel-badge--${v}`}
        href={directUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={`Assistir ${channel} em Direto`}
      >
        {channel}
      </a>
    );
  }

  return (
    <span className={`channel-badge channel-badge--${v}`} title={channel}>
      {channel}
    </span>
  );
}

export default memo(ChannelBadge);
