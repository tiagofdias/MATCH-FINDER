/**
 * ChannelPill — a large, tappable channel badge.
 * Opens the free-to-air live stream on web, or a native app chooser inside the APK.
 */
import { memo } from 'react';
import { registerPlugin, Capacitor } from '@capacitor/core';
import { getChannelMeta, getChannelUrl } from '../utils/channels';

const AppLauncher = registerPlugin('AppLauncher');

function ChannelPill({ channel, streamUrl, lang = 'pt' }) {
  const { color, bg, variant } = getChannelMeta(channel);
  const style = { '--ch': color, '--ch-bg': bg };

  let targetUrl = null;
  let title = '';
  if (variant === 'livemode') {
    targetUrl = streamUrl || 'https://www.youtube.com/channel/UCrYhacSar0c5Oq_Qdl3SH-g/live';
    title = lang === 'pt' ? 'Assistir transmissão em direto (CazéTV)' : 'Watch live stream (CazéTV)';
  } else {
    targetUrl = getChannelUrl(channel);
    title = lang === 'pt' ? `Assistir ${channel} em direto` : `Watch ${channel} live`;
  }

  const isNative = Capacitor.isNativePlatform();

  const handleClick = (e) => {
    if (isNative && targetUrl) {
      e.preventDefault();
      e.stopPropagation();
      AppLauncher.openChooser({ url: targetUrl }).catch((err) =>
        console.error('Failed to open custom app chooser:', err)
      );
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
          className="mf-channel"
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
        className="mf-channel"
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
