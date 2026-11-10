/**
 * Inside the Android app only: the website (design and code) updates by itself, because the
 * app opens the published site. Native changes (plugins, icon, permissions) need a new APK;
 * when app-version.json announces a newer versionCode than the installed one, show a banner
 * that downloads it. Self-contained (own styles), so it works with any version of the site.
 */
import { Capacitor } from '@capacitor/core';
import { App } from '@capacitor/app';

const DISMISS_KEY = 'matchfinder_dismissed_app_version';

function showBanner({ versionCode, apkUrl }) {
  const pt = (navigator.language || 'pt').startsWith('pt');
  const bar = document.createElement('div');
  bar.setAttribute('role', 'status');
  bar.style.cssText = 'position:fixed;left:12px;right:12px;top:calc(12px + env(safe-area-inset-top));z-index:2147483647;'
    + 'display:flex;align-items:center;gap:10px;padding:12px 12px 12px 16px;border-radius:16px;background:#14170a;color:#f4f5f0;'
    + 'font:500 15px/1.35 system-ui,-apple-system,Roboto,sans-serif;box-shadow:0 12px 40px rgba(0,0,0,.45);border:1px solid #3a4520;';
  const text = document.createElement('span');
  text.style.flex = '1';
  text.textContent = pt ? 'Há uma nova versão da app.' : 'A new version of the app is available.';
  const update = document.createElement('a');
  update.href = apkUrl;
  update.textContent = pt ? 'Atualizar' : 'Update';
  update.style.cssText = 'padding:10px 16px;border-radius:999px;background:#d5f777;color:#14170a;font-weight:700;text-decoration:none;white-space:nowrap;';
  const later = document.createElement('button');
  later.type = 'button';
  later.textContent = '×';
  later.setAttribute('aria-label', pt ? 'Mais tarde' : 'Later');
  later.style.cssText = 'width:36px;height:36px;border:0;border-radius:999px;background:transparent;color:inherit;font-size:22px;';
  later.onclick = () => {
    try { localStorage.setItem(DISMISS_KEY, String(versionCode)); } catch {}
    bar.remove();
  };
  bar.append(text, update, later);
  document.body.appendChild(bar);
}

export async function checkForAppUpdate() {
  if (!Capacitor.isNativePlatform()) return;
  try {
    const [{ build }, res] = await Promise.all([
      App.getInfo(),
      fetch(`${import.meta.env.BASE_URL || '/'}app-version.json?t=${Date.now()}`, { cache: 'no-store' }),
    ]);
    if (!res.ok) return;
    const latest = await res.json();
    const installed = Number(build);
    const available = Number(latest.versionCode);
    let dismissed = 0;
    try { dismissed = Number(localStorage.getItem(DISMISS_KEY) || 0); } catch {}
    if (available > installed && available > dismissed && latest.apkUrl) showBanner(latest);
  } catch {
    // No network or no plugin: nothing to announce.
  }
}
