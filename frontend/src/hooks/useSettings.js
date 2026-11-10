import { useEffect, useState } from 'react';

const KEY = 'matchfinder_settings';
const DEFAULTS = {
  theme: 'auto',      // 'auto' follows the device; 'light' | 'dark'
  textSize: 'large',  // 'normal' | 'large' | 'xlarge'
  lang: (() => { try { return (navigator.language || 'pt').startsWith('pt') ? 'pt' : 'en'; } catch { return 'pt'; } })(),
};

function load() {
  try { return { ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) || '{}') }; } catch { return DEFAULTS; }
}

/** Appearance settings kept on this device: theme, text size and language. */
export default function useSettings() {
  const [settings, setSettings] = useState(load);
  useEffect(() => {
    const root = document.documentElement;
    if (settings.theme === 'auto') root.removeAttribute('data-theme');
    else root.setAttribute('data-theme', settings.theme);
    root.setAttribute('data-text', settings.textSize);
    root.lang = settings.lang === 'pt' ? 'pt-PT' : 'en';
    try { localStorage.setItem(KEY, JSON.stringify(settings)); } catch {}
  }, [settings]);
  const update = patch => setSettings(prev => ({ ...prev, ...patch }));
  return [settings, update];
}
