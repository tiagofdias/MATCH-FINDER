/**
 * A channel name, large and readable. Free channels with a live page become a link
 * ("Ver em direto"); inside the Android app it opens the native app chooser.
 */
import { memo } from 'react';
import { registerPlugin, Capacitor } from '@capacitor/core';
import { getChannelMeta, getChannelUrl, isChannelCanalAberto } from '../utils/channels';

const AppLauncher = registerPlugin('AppLauncher');

function ChannelPill({ channel, streamUrl, exactStreamUrl, lang = 'pt' }) {
  const { color } = getChannelMeta(channel);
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
  const inner = <>
    <span className="channel__dot" style={{ '--ch': color }} aria-hidden="true" />
    {channel}
    {free && <span className="channel__free">{pt ? 'Grátis' : 'Free'}</span>}
    {url && <span className="channel__go">{pt ? '· ver em direto' : '· watch live'}</span>}
  </>;

  if (!url) return <span className="channel">{inner}</span>;
  const label = pt ? `Ver ${channel} em direto` : `Watch ${channel} live`;
  if (Capacitor.isNativePlatform()) {
    return <button type="button" className="channel" aria-label={label} onClick={() =>
      AppLauncher.openChooser({ url }).catch(() => window.open(url, '_system'))}>{inner}</button>;
  }
  return <a className="channel" href={url} target="_blank" rel="noopener noreferrer" aria-label={label}>{inner}</a>;
}

export default memo(ChannelPill);
