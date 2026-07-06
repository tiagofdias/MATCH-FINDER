import { memo } from 'react';
import { registerPlugin, Capacitor } from '@capacitor/core';

const AppLauncher = registerPlugin('AppLauncher');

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

  let targetUrl = null;
  let title = '';

  if (v === 'livemode') {
    targetUrl = streamUrl || "https://www.youtube.com/channel/UCrYhacSar0c5Oq_Qdl3SH-g/live";
    title = "Assistir Transmissão em Direto (CazéTV)";
  } else {
    targetUrl = getChannelUrl(channel);
    title = `Assistir ${channel} em Direto`;
  }

  const isNative = Capacitor.isNativePlatform();

  const handleClick = (e) => {
    if (isNative && targetUrl) {
      e.preventDefault();
      e.stopPropagation();
      AppLauncher.openChooser({ url: targetUrl }).catch((err) => {
        console.error("Failed to open custom app chooser:", err);
      });
    }
  };

  if (targetUrl) {
    // On native: render as a clickable span (no href) so the WebView
    // doesn't intercept the URL and open it in the default browser.
    // On web: render as a normal <a> tag with href.
    if (isNative) {
      return (
        <span
          className={`channel-badge channel-badge--${v}`}
          role="button"
          tabIndex={0}
          title={title}
          onClick={handleClick}
          style={{ cursor: 'pointer' }}
        >
          {channel}
        </span>
      );
    }

    return (
      <a
        className={`channel-badge channel-badge--${v}`}
        href={targetUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={title}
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
