/** Installing the site as an app. Chrome announces it once, early, so listen from the start. */
import { useSyncExternalStore } from 'react';

let prompt = null;
const listeners = new Set();
const notify = () => listeners.forEach(f => f());
const win = typeof window === 'undefined' ? null : window;
win?.addEventListener?.('beforeinstallprompt', e => { e.preventDefault(); prompt = e; notify(); });
win?.addEventListener?.('appinstalled', () => { prompt = null; notify(); });

export const isInstalled = () => !!(window.Capacitor?.isNativePlatform?.()
  || window.matchMedia?.('(display-mode: standalone)').matches || navigator.standalone);
export const isIOS = () => /iPhone|iPad|iPod/.test(navigator.userAgent || '')
  || (/Macintosh/.test(navigator.userAgent || '') && navigator.maxTouchPoints > 1);

export async function install() {
  if (!prompt) return;
  const event = prompt;
  prompt = null; // Chrome lets each prompt be used once.
  notify();
  await event.prompt();
}

const subscribe = f => { listeners.add(f); return () => listeners.delete(f); };
export const useCanInstall = () => useSyncExternalStore(subscribe, () => !!prompt, () => false);
