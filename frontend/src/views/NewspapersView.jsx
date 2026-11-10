import { useEffect, useMemo, useState } from 'react';
import FullScreen, { closeFullScreen } from '../components/FullScreen';
import Icon from '../components/Icon';
import { COUNTRY_META, getCountryName, normalizeNewspapers } from '../utils/newspaperConstants';
import { dayLabel } from '../utils/sports';

const COUNTRY_ORDER = ['PT', 'ES', 'IT', 'FR', 'UK', 'BR', 'DE', 'AR', 'US'];
const countryRank = c => { const i = COUNTRY_ORDER.indexOf(c); return i === -1 ? 99 : i; };

/** Each paper's most recent cover across the archive, so a paper never "goes missing". */
export function latestCovers(byDate) {
  const latest = new Map();
  for (const date of Object.keys(byDate || {}).sort().reverse()) {
    for (const paper of normalizeNewspapers(byDate[date] || [])) {
      const key = paper.slug || `${paper.country}:${paper.name}`;
      if (!latest.has(key) && (paper.image || paper.original_image)) latest.set(key, { ...paper, date: paper.date || date });
    }
  }
  return [...latest.values()];
}

function Cover({ paper, lang, timezone, onOpen }) {
  const [src, setSrc] = useState(paper.image || paper.original_image);
  const [failed, setFailed] = useState(false);
  if (failed) return null; // A cover that cannot load is hidden rather than shown broken.
  return (
    <button type="button" className="cover" onClick={() => onOpen(paper)}>
      <img className="cover__img" src={src} alt="" loading="lazy" referrerPolicy="no-referrer"
        onError={() => (paper.original_image && src !== paper.original_image ? setSrc(paper.original_image) : setFailed(true))} />
      <span className="cover__name">{paper.name}</span>
      <span className="cover__date">{getCountryName(paper.country, lang)} · {dayLabel(paper.date, lang, timezone)}</span>
    </button>
  );
}

function CoverViewer({ paper, lang, onClose }) {
  const pt = lang === 'pt';
  const [zoom, setZoom] = useState(1);
  return (
    <FullScreen className="viewer" onClose={onClose} label={paper.name}>
      <div className="viewer__bar">
        <button type="button" className="btn btn--small" onClick={closeFullScreen}><Icon name="back" size={16} />{pt ? 'Voltar' : 'Back'}</button>
        <span className="viewer__title">{paper.name}</span>
        <button type="button" className="icon-btn" onClick={() => setZoom(z => Math.max(1, z - 0.5))} disabled={zoom <= 1} aria-label={pt ? 'Diminuir' : 'Zoom out'}><Icon name="zoomOut" size={20} /></button>
        <button type="button" className="icon-btn" onClick={() => setZoom(z => Math.min(4, z + 0.5))} disabled={zoom >= 4} aria-label={pt ? 'Aumentar' : 'Zoom in'}><Icon name="zoomIn" size={20} /></button>
      </div>
      <div className="viewer__scroll">
        <img className="viewer__img" src={paper.original_image || paper.image} alt={pt ? `Primeira página de ${paper.name}` : `${paper.name} front page`}
          referrerPolicy="no-referrer" style={{ width: `min(${zoom * 100}%, ${zoom * 900}px)` }}
          onError={e => { if (paper.image && e.currentTarget.src !== paper.image) e.currentTarget.src = paper.image; }} />
      </div>
    </FullScreen>
  );
}

export default function NewspapersView({ lang, timezone }) {
  const pt = lang === 'pt';
  const [byDate, setByDate] = useState(null);
  const [failed, setFailed] = useState(false);
  const [showOthers, setShowOthers] = useState(false);
  const [country, setCountry] = useState('PT');
  const [day, setDay] = useState('latest');
  const [open, setOpen] = useState(null);

  useEffect(() => {
    const base = import.meta.env.BASE_URL || '/';
    const url = window.Capacitor?.isNativePlatform?.() ? 'https://tiagofdias.github.io/MATCH-FINDER/newspapers.json' : `${base}newspapers.json`;
    fetch(`${url}?t=${Date.now()}`).then(r => (r.ok ? r.json() : Promise.reject())).then(setByDate).catch(() => setFailed(true));
  }, []);

  const papers = useMemo(() => {
    if (!byDate) return [];
    return day === 'latest' ? latestCovers(byDate) : normalizeNewspapers(byDate[day] || []).map(p => ({ ...p, date: p.date || day }));
  }, [byDate, day]);
  const days = useMemo(() => Object.keys(byDate || {}).filter(d => (byDate[d] || []).length).sort().reverse(), [byDate]);

  const sort = list => list.sort((a, b) => countryRank(a.country) - countryRank(b.country)
    || (COUNTRY_META[a.country]?.order || 99) - (COUNTRY_META[b.country]?.order || 99) || a.name.localeCompare(b.name, 'pt'));
  const sports = sort(papers.filter(p => p.category === 'desporto'));
  const others = papers.filter(p => p.category !== 'desporto');
  const otherCountries = [...new Set(others.map(p => p.country))].sort((a, b) => countryRank(a) - countryRank(b) || getCountryName(a, lang).localeCompare(getCountryName(b, lang), 'pt'));
  const othersShown = sort(others.filter(p => p.country === country));
  useEffect(() => { if (otherCountries.length && !otherCountries.includes(country)) setCountry(otherCountries[0]); }, [otherCountries.join(), country]); // eslint-disable-line react-hooks/exhaustive-deps

  const grid = list => <div className="covers">{list.map(p => <Cover key={`${p.country}:${p.slug}`} paper={p} lang={lang} timezone={timezone} onOpen={setOpen} />)}</div>;

  return (
    <>
      <header className="page-head">
        <div><h1 className="display">{pt ? 'Jornais' : "Front pages"}</h1><p className="intro__sub">{pt ? 'As primeiras páginas de hoje, de Portugal e do mundo.' : "Today's front pages from Portugal and the world."}</p></div>
        {days.length > 0 && <select className="select select--compact" value={day} onChange={e => setDay(e.target.value)} aria-label={pt ? 'Que capas mostrar' : 'Which covers to show'}>
          <option value="latest">{pt ? 'Capas mais recentes' : 'Latest covers'}</option>
          {days.map(d => <option key={d} value={d}>{dayLabel(d, lang, timezone)} ({d.split('-').reverse().slice(0, 2).join('/')})</option>)}
        </select>}
      </header>

      {byDate && <div className="chips-scroll chips-scroll--wrap" role="group" aria-label={pt ? 'Tipo de jornal' : 'Paper type'}>
        <button type="button" className="chip-btn" aria-pressed={!showOthers} onClick={() => setShowOthers(false)}>{pt ? 'Desportivos' : 'Sports'}<span className="chip-btn__count">{sports.length}</span></button>
        {others.length > 0 && <button type="button" className="chip-btn" aria-pressed={showOthers} onClick={() => setShowOthers(true)}>{pt ? 'Generalistas' : 'General'}<span className="chip-btn__count">{others.length}</span></button>}
        {showOthers && <select className="select select--compact" value={country} onChange={e => setCountry(e.target.value)} aria-label={pt ? 'País' : 'Country'}>
          {otherCountries.map(c => <option key={c} value={c}>{getCountryName(c, lang)} ({others.filter(p => p.country === c).length})</option>)}
        </select>}
      </div>}

      {!byDate && !failed && <div className="loading" role="status"><span className="spinner" />{pt ? 'A carregar capas…' : 'Loading covers…'}</div>}
      {failed && <p className="notice" role="alert">{pt ? 'Não foi possível carregar as capas. Tente mais tarde.' : 'Could not load the covers. Try again later.'}</p>}

      {byDate && (showOthers ? grid(othersShown)
        : sports.length ? grid(sports) : <div className="empty"><p className="empty__title">{pt ? 'Sem capas desportivas neste dia' : 'No sports covers for this day'}</p></div>)}

      {open && <CoverViewer paper={open} lang={lang} onClose={() => setOpen(null)} />}
    </>
  );
}
