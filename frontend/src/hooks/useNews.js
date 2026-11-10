import { useEffect, useState } from 'react';

/** Sports news (news.json), loaded once and shared by Notícias and Favoritos. */
export default function useNews() {
  const [state, setState] = useState({ articles: [], loading: true, error: false });
  useEffect(() => {
    let active = true;
    const base = import.meta.env.BASE_URL || '/';
    const url = window.Capacitor?.isNativePlatform?.()
      ? 'https://tiagofdias.github.io/MATCH-FINDER/news.json'
      : `${base}news.json`;
    fetch(`${url}?t=${Date.now()}`)
      .then(r => (r.ok ? r.json() : Promise.reject(new Error(`HTTP ${r.status}`))))
      .then(data => {
        if (!active) return;
        // Only articles from the current pipeline: tagged with a sport and with the full text.
        const articles = (Array.isArray(data) ? data : []).filter(a => a.sport && a.paragraphs?.length);
        setState({ articles, loading: false, error: false });
      })
      .catch(() => active && setState({ articles: [], loading: false, error: true }));
    return () => { active = false; };
  }, []);
  return state;
}
