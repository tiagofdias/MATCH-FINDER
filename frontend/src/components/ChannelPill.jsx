/**
 * ChannelPill — a large, tappable channel badge.
 * Opens the free-to-air live stream on web, or a native app chooser inside the APK.
 */
import { memo } from 'react';
import { registerPlugin, Capacitor } from '@capacitor/core';
import { getChannelMeta, getChannelUrl } from '../utils/channels';

const AppLauncher = registerPlugin('AppLauncher');

function ChannelPill({ channel, streamUrl, exactStreamUrl, lang = 'pt' }) {
  const { color, bg, variant } = getChannelMeta(channel);
  const style = { '--ch': color, '--ch-bg': bg, touchAction: 'manipulation' };

  const streamMatchesChannel = streamUrl && (
    (/livemode/i.test(channel) && /youtube\.com|youtu\.be|livemode/i.test(streamUrl)) ||
    (/^RTP (?:Desporto|Arena)/i.test(channel) && /rtp\.pt|youtube\.com|twitch\.tv/i.test(streamUrl)) ||
    (/DAZN ONLINE/i.test(channel) && /dazn/i.test(streamUrl))
  );
  let targetUrl = exactStreamUrl || (streamMatchesChannel ? streamUrl : null) || getChannelUrl(channel);

  // Restrict DAZN stream links to DAZN Online ONLY
  const u = channel.toUpperCase().trim();
  const isDaznOnline = u === 'DAZN ONLINE';
  const isDaznLinear = u.startsWith('DAZN') && !isDaznOnline;

  if (isDaznLinear) {
    targetUrl = null; // Linear channels (e.g. DAZN 1) are never clickable links
  } else if (streamUrl && streamUrl.toLowerCase().includes('dazn') && !isDaznOnline) {
    // Other channels (e.g. TVI, BTV) should not use the DAZN streamUrl
    targetUrl = getChannelUrl(channel);
  }

  let title = '';
  if (variant === 'livemode') {
    title = lang === 'pt' ? 'Assistir transmissão em direto (LivemodeTV)' : 'Watch live stream (LivemodeTV)';
  } else {
    title = lang === 'pt' ? `Assistir ${channel} em direto` : `Watch ${channel} live`;
  }

  const isNative = Capacitor.isNativePlatform();

  const handleClick = (e) => {
    if (isNative && targetUrl) {
      e.preventDefault();
      e.stopPropagation();
      AppLauncher.openChooser({ url: targetUrl }).catch((err) => {
        console.error('Failed to open custom app chooser:', err);
        // Fallback: open URL directly in a browser if the chooser fails
        try {
          window.open(targetUrl, '_system');
        } catch {
          window.open(targetUrl, '_blank');
        }
      });
    }
  };

  const inner = (
    <>
      <span className="mf-channel__dot" aria-hidden="true" />
      {channel}
    </>
  );

  if (targetUrl) {
    if (isNative) {
      return (
        <button
          type="button"
          className="mf-channel mf-channel--link"
          style={style}
          title={title}
          aria-label={title}
          onClick={handleClick}
        >
          {inner}
        </button>
      );
    }
    return (
      <a
        className="mf-channel mf-channel--link"
        style={style}
        href={targetUrl}
        target="_blank"
        rel="noopener noreferrer"
        title={title}
        aria-label={title}
      >
        {inner}
      </a>
    );
  }

  return (
    <span className="mf-channel" style={style} title={channel}>
      {inner}
    </span>
  );
}

export default memo(ChannelPill);

