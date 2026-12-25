/**
 * A channel's name as a small pill at the end of a game, or `wide` in the game's details.
 * Channels with a public live page are links (inside the Android app they open the app chooser).
 */
import { memo } from 'react';
import { registerPlugin, Capacitor } from '@capacitor/core';
import { channelName, getChannelUrl, isChannelCanalAberto } from '../utils/channels';
import Icon from './Icon';

const AppLauncher = registerPlugin('AppLauncher');

function ChannelPill({ channel, streamUrl, exactStreamUrl, offer, lang = 'pt', variant = 'pill' }) {
  const pt = lang === 'pt';
  const u = channel.toUpperCase().trim();
  const isDaznOnline = u === 'DAZN ONLINE';
  const streamMatchesChannel = streamUrl && (
    (/livemode/i.test(channel) && /youtube\.com|youtu\.be|livemode/i.test(streamUrl)) ||
    (/^RTP (?:Desporto|Arena)/i.test(channel) && /rtp\.pt|youtube\.com|twitch\.tv/i.test(streamUrl)) ||
    (isDaznOnline && /dazn/i.test(streamUrl))
  );
  let url = exactStreamUrl || (streamMatchesChannel ? streamUrl : null) || getChannelUrl(channel);
  if (u.startsWith('DAZN') && !isDaznOnline && !offer) url = null; // Linear pay channels have no public stream.

  const free = offer || isChannelCanalAberto(channel);
  const cost = free ? (pt ? 'Grátis' : 'Free') : (pt ? 'Canal pago' : 'Pay channel');
  const name = channelName(channel);
  const label = !url ? name : offer ? (pt ? `Ver na ${name}` : `Watch on ${name}`) : (pt ? `Ver ${name} em direto` : `Watch ${name} live`);
  const className = `ch ch--${variant} ${free ? 'ch--free' : ''} ${url ? 'ch--link' : ''}`;
  const inner = variant === 'pill'
    ? <>{url && <Icon name="play" size={12} />}{name}{free && <span className="visually-hidden"> ({cost.toLowerCase()})</span>}</>
    : <><span>{label}</span>
        <span className="ch__cost">{offer?.account ? (pt ? 'Grátis com conta' : 'Free with account') : cost}</span>
        {url && <Icon name="play" size={16} />}</>;

  if (!url) return <span className={className}>{inner}</span>;
  if (Capacitor.isNativePlatform()) {
    return <button type="button" className={className} aria-label={label}
      onClick={() => AppLauncher.openChooser({ url }).catch(() => window.open(url, '_system'))}>{inner}</button>;
  }
  return <a className={className} href={url} target="_blank" rel="noopener noreferrer" aria-label={label}>{inner}</a>;
}

export default memo(ChannelPill);
