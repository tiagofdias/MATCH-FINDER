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
        <button type="button" className="btn" onClick={closeFullScreen}><Icon name="back" />{pt ? 'Voltar' : 'Back'}</button>
        <span className="viewer__title">{paper.name}</span>
        <button type="button" className="btn" onClick={() => setZoom(z => Math.max(1, z - 0.5))} disabled={zoom <= 1}><Icon name="zoomOut" />{pt ? 'Diminuir' : 'Smaller'}</button>
        <button type="button" className="btn" onClick={() => setZoom(z => Math.min(4, z + 0.5))} disabled={zoom >= 4}><Icon name="zoomIn" />{pt ? 'Aumentar' : 'Larger'}</button>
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
      <h1 className="page-title">{pt ? 'Capas dos jornais' : 'Newspaper front pages'}</h1>
      <p className="page-intro">{pt ? 'A primeira página mais recente de cada jornal. Toque numa capa para a ver em grande.' : "Each paper's latest front page. Tap a cover to see it full size."}</p>

      {days.length > 0 && <label className="field" style={{ maxWidth: '22rem' }}>{pt ? 'Que capas mostrar' : 'Which covers to show'}
        <select className="select" value={day} onChange={e => setDay(e.target.value)}>
          <option value="latest">{pt ? 'As mais recentes de cada jornal' : 'Latest of each paper'}</option>
          {days.map(d => <option key={d} value={d}>{pt ? 'Só de ' : 'Only from '}{dayLabel(d, lang, timezone)} ({d.split('-').reverse().join('/')})</option>)}
        </select>
      </label>}

      {!byDate && !failed && <div className="loading" role="status"><span className="spinner" />{pt ? 'A carregar capas…' : 'Loading covers…'}</div>}
      {failed && <p className="notice notice--warn section" role="alert">{pt ? 'Não foi possível carregar as capas. Tente mais tarde.' : 'Could not load the covers. Try again later.'}</p>}

      {byDate && <>
        <section className="section" aria-labelledby="sports-papers">
          <h2 className="section__title" id="sports-papers">{pt ? 'Jornais desportivos' : 'Sports papers'}</h2>
          {sports.length ? grid(sports) : <p className="muted">{pt ? 'Não há capas desportivas para este dia.' : 'No sports covers for this day.'}</p>}
        </section>

        {others.length > 0 && <section className="section" aria-labelledby="other-papers">
          <h2 className="section__title" id="other-papers">{pt ? 'Outros jornais' : 'Other papers'}</h2>
          {!showOthers
            ? <button type="button" className="btn" onClick={() => setShowOthers(true)}><Icon name="paper" />{pt ? `Mostrar jornais generalistas (${others.length})` : `Show general papers (${others.length})`}</button>
            : <>
              <label className="field" style={{ maxWidth: '22rem', marginBottom: '1rem' }}>{pt ? 'País' : 'Country'}
                <select className="select" value={country} onChange={e => setCountry(e.target.value)}>
                  {otherCountries.map(c => <option key={c} value={c}>{getCountryName(c, lang)} ({others.filter(p => p.country === c).length})</option>)}
                </select>
              </label>
              {grid(othersShown)}
            </>}
        </section>}
      </>}

      {open && <CoverViewer paper={open} lang={lang} onClose={() => setOpen(null)} />}
    </>
  );
}
