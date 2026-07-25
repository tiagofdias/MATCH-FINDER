import { useState, useEffect, useRef, useMemo } from 'react';
import CalendarModal from './CalendarModal';
import DateNavigator from './DateNavigator';
import NewspaperLightbox from './NewspaperLightbox';
import {
  COUNTRY_META,
  SUBCATEGORY_META,
  getCountryName,
} from '../utils/newspaperConstants';

function decodeHtmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export default function NewspapersView({
  lang = 'pt',
  timezone,
  activeNewspaper = 'a-bola',
  onChangeNewspaper,
  activeCountry = 'all',
  onSelectCountry = () => {},
  activeCategory = 'all',
  onSelectCategory = () => {},
  onAvailableNewspapersChange,
  onAvailableCountriesChange,
}) {
  const [selectedDate, setSelectedDate] = useState(() => {
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  });

  const [covers, setCovers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [allCoversData, setAllCoversData] = useState(null);
  const [isLightboxOpen, setIsLightboxOpen] = useState(false);

  const containerRef = useRef(null);

  // Load static newspapers database once at startup
  useEffect(() => {
    let active = true;
    async function loadStaticCovers() {
      try {
        const baseUrl = import.meta.env.BASE_URL || '/';
        const response = await fetch(`${baseUrl}newspapers.json?t=${Date.now()}`);
        if (!response.ok) {
          throw new Error('Static newspapers.json response not OK');
        }
        const data = await response.json();
        if (active) {
          setAllCoversData(data);
        }
      } catch (err) {
        console.warn('Failed to load static newspapers.json, falling back to API:', err);
      }
    }
    loadStaticCovers();
    return () => {
      active = false;
    };
  }, []);

  // Fetch covers logic
  useEffect(() => {
    let active = true;
    async function fetchCovers() {
      setLoading(true);
      setError(null);
      try {
        const response = await fetch(`/api/front-pages?date=${selectedDate}`);
        if (!response.ok) {
          throw new Error(`HTTP error: ${response.status}`);
        }
        const data = await response.json();
        if (active) {
          setCovers(data);
        }
      } catch (err) {
        console.warn('API /api/front-pages failed or unavailable, using static newspapers.json fallback:', err);
        try {
          let staticData = allCoversData;
          if (!staticData) {
            const baseUrl = import.meta.env.BASE_URL || '/';
            const res = await fetch(`${baseUrl}newspapers.json?t=${Date.now()}`);
            if (res.ok) {
              staticData = await res.json();
              if (active) setAllCoversData(staticData);
            }
          }
          if (staticData && active) {
            const aggregatedCovers = [];
            const seenSlugs = new Set();
            const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: timezone });
            const isTodaySelected = selectedDate === todayStr;

            // 1. Direct covers for selectedDate
            const directList = staticData[selectedDate] || [];
            for (const paper of directList) {
              if (!seenSlugs.has(paper.slug)) {
                seenSlugs.add(paper.slug);
                aggregatedCovers.push(paper);
              }
            }

            // 2. If viewing Today, include active weekend weekly publications (e.g., Friday weekly editions)
            if (isTodaySelected) {
              const availableDates = Object.keys(staticData).sort((a, b) => b.localeCompare(a));
              for (const dateStr of availableDates) {
                if (dateStr <= selectedDate) {
                  const list = staticData[dateStr] || [];
                  for (const paper of list) {
                    if (!seenSlugs.has(paper.slug)) {
                      seenSlugs.add(paper.slug);
                      aggregatedCovers.push(paper);
                    }
                  }
                }
              }
            }

            setCovers(aggregatedCovers);
            setError(null);
          } else if (active) {
            setError(lang === 'pt' ? 'Erro ao carregar capas de jornais.' : 'Failed to load newspaper covers.');
          }
        } catch (staticErr) {
          console.error('Static fallback also failed:', staticErr);
          if (active) {
            setError(lang === 'pt' ? 'Erro ao carregar capas de jornais.' : 'Failed to load newspaper covers.');
          }
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }
    fetchCovers();
    return () => {
      active = false;
    };
  }, [selectedDate, lang, allCoversData]);

  const changeDate = (days) => {
    const current = new Date(selectedDate);
    current.setDate(current.getDate() + days);
    const year = current.getFullYear();
    const month = String(current.getMonth() + 1).padStart(2, '0');
    const day = String(current.getDate()).padStart(2, '0');
    setSelectedDate(`${year}-${month}-${day}`);
  };

  const formatSelectedDate = (dateStr) => {
    if (!dateStr) return '';
    const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: timezone });
    const tomorrow = new Date();
    tomorrow.setDate(tomorrow.getDate() + 1);
    const tomorrowStr = tomorrow.toLocaleDateString('en-CA', { timeZone: timezone });

    const [year, month, day] = dateStr.split('-').map(Number);
    const localDate = new Date(year, month - 1, day);

    let prefix = '';
    if (dateStr === todayStr) {
      prefix = lang === 'pt' ? 'Hoje' : 'Today';
    } else if (dateStr === tomorrowStr) {
      prefix = lang === 'pt' ? 'Amanhã' : 'Tomorrow';
    } else {
      let weekday = localDate.toLocaleDateString(lang === 'pt' ? 'pt-PT' : 'en-US', { weekday: 'long' });
      weekday = weekday.replace(/-feira/gi, '');
      prefix = weekday.charAt(0).toUpperCase() + weekday.slice(1);
    }

    const dayAndMonth = localDate.toLocaleDateString(lang === 'pt' ? 'pt-PT' : 'en-US', { day: 'numeric', month: 'long' });
    return `${prefix}, ${dayAndMonth}`;
  };

  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: timezone });

  const availableDates = allCoversData ? Object.keys(allCoversData).sort((a, b) => b.localeCompare(a)) : [];
  const oldestDate = availableDates.length > 0 ? availableDates[availableDates.length - 1] : null;

  const prevEnabled = (() => {
    if (!oldestDate) return false;
    try {
      const parts = selectedDate.split('-');
      const d = new Date(parts[0], parts[1] - 1, parts[2]);
      d.setDate(d.getDate() - 1);
      const prevStr = d.toLocaleDateString('en-CA');
      return prevStr >= oldestDate;
    } catch {
      return false;
    }
  })();

  const nextEnabled = (() => {
    try {
      const parts = selectedDate.split('-');
      const d = new Date(parts[0], parts[1] - 1, parts[2]);
      d.setDate(d.getDate() + 1);
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}` <= todayStr;
    } catch {
      return false;
    }
  })();

  const handleOpenPaperLightbox = (slug) => {
    onChangeNewspaper(slug);
    setIsLightboxOpen(true);
  };

const PT_SLUGS_SET = new Set([
  'a-bola',
  'record',
  'record-pt',
  'o-jogo',
  'correio-da-manha',
  'jornal-de-noticias',
  'publico',
  'diario-de-noticias',
  'expresso',
  'expresso-pt',
  'nascer-do-sol',
  'o-jornal-economico',
  'jornal-de-negocios'
]);

  // Filter covers by selected date and country (deduplicating by normalized paper name)
  const validCovers = useMemo(() => {
    const raw = (covers || []).filter((c) => {
      if (!c || (!c.image && !c.original_image)) return false;
      if (activeCountry === 'PT' && !PT_SLUGS_SET.has(c.slug)) return false;
      const countryMatch = activeCountry === 'all' || c.country === activeCountry;
      return countryMatch;
    });

    const seenNames = new Set();
    const unique = [];
    for (const c of raw) {
      const norm = (c.name || '').toLowerCase().trim();
      if (!seenNames.has(norm)) {
        seenNames.add(norm);
        unique.push(c);
      }
    }

    const categoryPriority = {
      desporto: 1,
      geral: 2,
      economia: 3,
    };

    return unique.sort((a, b) => {
      const countryOrderA = COUNTRY_META[a.country]?.order || 99;
      const countryOrderB = COUNTRY_META[b.country]?.order || 99;
      if (countryOrderA !== countryOrderB) return countryOrderA - countryOrderB;

      const catOrderA = categoryPriority[a.category] || 99;
      const catOrderB = categoryPriority[b.category] || 99;
      if (catOrderA !== catOrderB) return catOrderA - catOrderB;

      return (a.name || '').localeCompare(b.name || '');
    });
  }, [covers, activeCountry]);

  const validCoversKey = validCovers.map((c) => c.slug).join(',');
  useEffect(() => {
    if (onAvailableNewspapersChange) {
      onAvailableNewspapersChange(validCovers.map((c) => ({ id: c.slug, name: c.name })));
    }
  }, [validCoversKey, onAvailableNewspapersChange]);

  useEffect(() => {
    if (onAvailableCountriesChange && covers && covers.length > 0) {
      const presentCountries = Array.from(new Set(covers.map((c) => c.country).filter(Boolean)));
      onAvailableCountriesChange(presentCountries);
    }
  }, [covers, onAvailableCountriesChange]);

  // Group covers by country for section headers
  const coversByCountry = useMemo(() => {
    const map = {};
    for (const c of validCovers) {
      const countryCode = c.country || 'PT';
      if (!map[countryCode]) map[countryCode] = [];
      map[countryCode].push(c);
    }
    return map;
  }, [validCovers]);

  const sortedCountryCodes = useMemo(() => {
    return Object.keys(coversByCountry).sort((a, b) => {
      const orderA = COUNTRY_META[a]?.order || 99;
      const orderB = COUNTRY_META[b]?.order || 99;
      return orderA - orderB;
    });
  }, [coversByCountry]);
  const newspaperCounts = useMemo(() => {
    if (!allCoversData) return {};
    const map = {};
    for (const d of Object.keys(allCoversData)) {
      map[d] = (allCoversData[d] || []).length;
    }
    return map;
  }, [allCoversData]);

  return (
    <div className="mf-newspapers" ref={containerRef}>
      {/* ─── Same Date Navigator from Matches Screen ─── */}
      <DateNavigator
        dates={availableDates}
        selectedDate={selectedDate}
        onSelectDate={setSelectedDate}
        lang={lang}
        timezone={timezone}
        gameCounts={newspaperCounts}
        itemType="newspapers"
      />

      {/* ─── Content Area ─── */}
      {loading ? (
        <div className="mf-news-loading">
          <div className="mf-news-spinner" />
          <p>{lang === 'pt' ? 'A carregar capas…' : 'Loading covers…'}</p>
        </div>
      ) : error ? (
        <div className="mf-news-error">
          <span className="mf-news-error-icon">⚠️</span>
          <p>{error}</p>
          <button className="mf-news-retry-btn" onClick={() => setSelectedDate(selectedDate)}>
            {lang === 'pt' ? 'Tentar novamente' : 'Try again'}
          </button>
        </div>
      ) : validCovers.length === 0 ? (
        <div className="mf-news-empty">
          <span className="mf-news-empty-icon">📰</span>
          <h3>{lang === 'pt' ? 'Capas indisponíveis' : 'Covers unavailable'}</h3>
          <p>
            {lang === 'pt'
              ? 'Não existem capas com os filtros selecionados para a data atual.'
              : 'No covers available matching selected filters for this date.'}
          </p>
        </div>
      ) : (
        /* ─── Grouped by Country Section View ─── */
        <div className="mf-news-country-sections">
          {sortedCountryCodes.map((code) => {
            const countryCovers = coversByCountry[code] || [];
            if (countryCovers.length === 0) return null;

            return (
              <div key={code} className="mf-news-country-section">
                {/* Country Section Header */}
                <div className="mf-news-country-header">
                  <h2 className="mf-news-country-title">{getCountryName(code, lang)}</h2>
                  <span className="mf-news-country-count">({countryCovers.length})</span>
                </div>

                {/* Grid of covers for this country */}
                <div className="mf-news-grid">
                  {countryCovers.map((cover) => (
                    <NewspaperCard
                      key={cover.slug}
                      cover={cover}
                      isSelected={cover.slug === activeNewspaper}
                      onOpen={() => handleOpenPaperLightbox(cover.slug)}
                      lang={lang}
                    />
                  ))}
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* ─── Lightbox Reader ─── */}
      <NewspaperLightbox
        isOpen={isLightboxOpen}
        onClose={() => setIsLightboxOpen(false)}
        covers={validCovers}
        activeNewspaper={activeNewspaper}
        onChangeNewspaper={onChangeNewspaper}
        selectedDate={selectedDate}
        formattedDate={formatSelectedDate(selectedDate)}
        onChangeDate={changeDate}
        prevDateEnabled={prevEnabled}
        nextDateEnabled={nextEnabled}
        onOpenCalendar={() => setIsCalendarOpen(true)}
        lang={lang}
      />
    </div>
  );
}

// ─── Individual Newspaper Card Component ───
function NewspaperCard({ cover, isSelected, onOpen, lang }) {
  return (
    <div
      className={`mf-news-card mf-news-card--${cover.slug} ${
        isSelected ? 'mf-news-card--selected' : ''
      }`}
      onClick={onOpen}
      role="button"
      tabIndex={0}
      onKeyDown={(e) => {
        if (e.key === 'Enter' || e.key === ' ') {
          e.preventDefault();
          onOpen();
        }
      }}
      aria-label={`${lang === 'pt' ? 'Abrir' : 'Open'} ${cover.name}`}
    >
      {/* Cover Image */}
      <div className="mf-news-card__img-wrap">
        <img
          src={cover.original_image || cover.image}
          alt={cover.name}
          className="mf-news-card__img"
          loading="lazy"
          referrerPolicy="no-referrer"
        />

        {/* Hover/Tap Overlay */}
        <div className="mf-news-card__overlay">
          <span className="mf-news-card__read-btn">
            {lang === 'pt' ? 'Ler' : 'Read'}
          </span>
        </div>
      </div>

      {/* Newspaper Name Label */}
      <div className="mf-news-card__label">
        <span className="mf-news-card__name">{decodeHtmlEntities(cover.name)}</span>
      </div>
    </div>
  );
}
