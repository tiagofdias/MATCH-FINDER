import { useState } from 'react';
import Icon from './Icon';
import { install, useCanInstall } from '../utils/install';

const KEY = 'matchfinder_install_dismissed';

/** Offered once on phones that can install the site; afterwards it lives in Definições. */
export default function InstallBanner({ pt }) {
  const canInstall = useCanInstall();
  const [hidden, setHidden] = useState(() => { try { return !!localStorage.getItem(KEY); } catch { return false; } });
  if (!canInstall || hidden) return null;
  const dismiss = () => { setHidden(true); try { localStorage.setItem(KEY, '1'); } catch {} };
  return (
    <div className="install">
      <p>{pt ? 'Tenha os jogos no ecrã principal do telemóvel.' : 'Keep the games on your home screen.'}</p>
      <button type="button" className="btn btn--primary" onClick={install}>{pt ? 'Instalar' : 'Install'}</button>
      <button type="button" className="icon-btn" onClick={dismiss} aria-label={pt ? 'Agora não' : 'Not now'}><Icon name="close" size={18} /></button>
    </div>
  );
}
