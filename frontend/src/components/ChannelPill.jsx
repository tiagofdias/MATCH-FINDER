/**
 * A channel in the broadcaster's own colours. As a `tile` it is the coloured end of a game row,
 * with the channel number large, because the number is what you type on the remote.
 * Channels with a public live page are links (inside the Android app they open the app chooser).
 */
import { memo } from 'react';
import { registerPlugin, Capacitor } from '@capacitor/core';
import { getChannelBrand, getChannelUrl, isChannelCanalAberto, splitChannel } from '../utils/channels';
import Icon from './Icon';

const AppLauncher = registerPlugin('AppLauncher');

function ChannelPill({ channel, streamUrl, exactStreamUrl, lang = 'pt', variant = 'tile' }) {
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
  const { name, number } = splitChannel(channel);
  const label = url ? (pt ? `Ver ${channel} em direto` : `Watch ${channel} live`) : channel;
  const className = `ch ch--${variant} ${url ? 'ch--link' : ''}`;
  const style = { '--ch': bg, '--ch-ink': fg };
  const inner = variant === 'tile'
    ? <><span className={`ch__name ${number ? '' : 'ch__name--only'}`}>{name}</span>
        {number && <span className="ch__num">{number}</span>}
        {url && <Icon name="play" size={12} className="ch__play" />}</>
    : <><span className="ch__name">{url ? label : channel}</span>
        <span className="ch__cost">{free ? (pt ? 'Grátis' : 'Free') : (pt ? 'Canal pago' : 'Pay channel')}</span>
        {url && <Icon name="play" size={16} />}</>;

  if (!url) return <span className={className} style={style}>{inner}</span>;
  if (Capacitor.isNativePlatform()) {
    return <button type="button" className={className} style={style} aria-label={label}
      onClick={() => AppLauncher.openChooser({ url }).catch(() => window.open(url, '_system'))}>{inner}</button>;
  }
  return <a className={className} style={style} href={url} target="_blank" rel="noopener noreferrer" aria-label={label}>{inner}</a>;
}

export default memo(ChannelPill);
