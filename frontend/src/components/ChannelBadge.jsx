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

function ChannelBadge({ channel, streamUrl }) {
  const v = getVariant(channel);

  if (v === 'livemode') {
    const url = streamUrl || "https://www.youtube.com/channel/UCrYhacSar0c5Oq_Qdl3SH-g/live";
    return (
      <a
        className="channel-badge channel-badge--livemode"
        href={url}
        target="_blank"
        rel="noopener noreferrer"
        title="Assistir Transmissão em Direto (CazéTV)"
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
