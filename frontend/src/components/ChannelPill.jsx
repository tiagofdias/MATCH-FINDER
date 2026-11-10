/**
 * A channel as a small badge in the broadcaster's own colours. Free-to-air channels say so;
 * those with a public live page are links (inside the Android app they open the app chooser).
 */
import { memo } from 'react';
import { registerPlugin, Capacitor } from '@capacitor/core';
import { getChannelBrand, getChannelUrl, isChannelCanalAberto } from '../utils/channels';

const AppLauncher = registerPlugin('AppLauncher');

function ChannelPill({ channel, streamUrl, exactStreamUrl, lang = 'pt' }) {
  const pt = lang === 'pt';
  const u = channel.toUpperCase().trim();
  const isDaznOnline = u === 'DAZN ONLINE';
  const streamMatchesChannel = streamUrl && (
    (/livemode/i.test(channel) && /youtube\.com|youtu\.be|livemode/i.test(streamUrl)) ||
    (/^RTP (?:Desporto|Arena)/i.test(channel) && /rtp\.pt|youtube\.com|twitch\.tv/i.test(streamUrl)) ||
    (isDaznOnline && /dazn/i.test(streamUrl))
  );
  let url = exactStreamUrl || (streamMatchesChannel ? streamUrl : null) || getChannelUrl(channel);
  if (u.startsWith('DAZN') && !isDaznOnline) url = null; // Linear pay channels have no public stream.

  const free = isChannelCanalAberto(channel);
  const [bg, fg] = getChannelBrand(channel);
  const inner = <>
    <span className="ch__name" style={{ background: bg, color: fg }}>{channel}</span>
  </>;
  if (!url) return <span className="ch" title={free ? (pt ? 'Canal aberto, grátis' : 'Free-to-air') : channel}>{inner}</span>;

  const label = pt ? `Ver ${channel} em direto` : `Watch ${channel} live`;
  if (Capacitor.isNativePlatform()) {
    return <button type="button" className="ch ch--link" aria-label={label} title={label}
      onClick={() => AppLauncher.openChooser({ url }).catch(() => window.open(url, '_system'))}>{inner}</button>;
  }
  return <a className="ch ch--link" href={url} target="_blank" rel="noopener noreferrer" aria-label={label} title={label}>{inner}</a>;
}

export default memo(ChannelPill);
