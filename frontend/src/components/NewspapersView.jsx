import { useState, useEffect, useRef } from 'react';
import CalendarModal from './CalendarModal';
import NewspaperLightbox from './NewspaperLightbox';

const PT_SPORTS_SLUGS = [
  'a-bola', 'record', 'o-jogo', 'jm-desporto', 'jm-desporto-10325',
  'o-benfica', 'jornal-sporting', 'dragoes', 'revista-liga-te',
  'desportivo-de-guimaraes', 'ataque-jn', 'mais-sport-cm', 'dn-sport',
  'pro-runners-magazine', 'equitacao'
];

function decodeHtmlEntities(str) {
  if (!str) return '';
  return str
    .replace(/&#39;/g, "'")
    .replace(/&amp;/g, "&")
    .replace(/&quot;/g, '"')
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">");
}

export const NEWSPAPER_CATEGORIES = [
  { id: 'desporto', labelPt: 'Desporto', labelEn: 'Sports', icon: '🏆' },
  { id: 'nacional', labelPt: 'Nacional', labelEn: 'National', icon: '📰' },
  { id: 'economia', labelPt: 'Economia', labelEn: 'Economy', icon: '📈' },
  { id: 'revistas', labelPt: 'Revistas', labelEn: 'Magazines', icon: '📖' },
  { id: 'internacional', labelPt: 'Internacional', labelEn: 'International', icon: '🌍' },
  { id: 'local', labelPt: 'Local', labelEn: 'Regional', icon: '📍' },
];

export default function NewspapersView({
  lang = 'pt',
  timezone,
  activeNewspaper = 'a-bola',
  onChangeNewspaper,
  activeCategory = 'desporto',
  onSelectCategory = () => {},
  onAvailableNewspapersChange,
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
  const [staticLoadFailed, setStaticLoadFailed] = useState(false);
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
        if (active) {
          setStaticLoadFailed(true);
        }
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
            let dateCovers = staticData[selectedDate] || [];
            if (dateCovers.length === 0) {
              const availableDates = Object.keys(staticData).sort((a, b) => b.localeCompare(a));
              for (const d of availableDates) {
                if (staticData[d] && staticData[d].length > 0) {
                  dateCovers = staticData[d];
                  setSelectedDate(d);
                  break;
                }
              }
            }
            setCovers(dateCovers);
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

  const prevEnabled = (() => {
    try {
      const parts = selectedDate.split('-');
      const d = new Date(parts[0], parts[1] - 1, parts[2]);
      d.setDate(d.getDate() - 1);
      return (new Date(todayStr).getTime() - d.getTime()) <= 30 * 24 * 60 * 60 * 1000;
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

  // Filter covers for the selected date matching the active category
  const validCovers = (covers || [])
    .filter((c) => {
      if (!c || (!c.image && !c.original_image)) return false;
      const cat = c.category || 'desporto';
      return cat === activeCategory;
    })
    .sort((a, b) => {
      if (activeCategory === 'desporto') {
        const idxA = PT_SPORTS_SLUGS.indexOf(a.slug);
        const idxB = PT_SPORTS_SLUGS.indexOf(b.slug);
        if (idxA !== -1 && idxB !== -1) return idxA - idxB;
        if (idxA !== -1) return -1;
        if (idxB !== -1) return 1;
      }
      return (a.name || '').localeCompare(b.name || '');
    });

  const validCoversKey = validCovers.map((c) => c.slug).join(',');
  useEffect(() => {
    if (onAvailableNewspapersChange) {
      onAvailableNewspapersChange(validCovers.map((c) => ({ id: c.slug, name: c.name })));
    }
  }, [validCoversKey, onAvailableNewspapersChange]);

  return (
    <div className="mf-newspapers">
      {/* Modern Newsstand Top Header */}
      <div className="mf-newsstand-header">
        {/* Date Navigator */}
        <div className="mf-date-navigator-container">
          <div className="mf-date-navigator">
            <button
              type="button"
              className="mf-date-nav-arrow"
              disabled={!prevEnabled}
              onClick={() => changeDate(-1)}
              aria-label={lang === 'pt' ? 'Dia anterior' : 'Previous day'}
            >
              ◂
            </button>

            <button
              type="button"
              className="mf-date-display-btn"
              onClick={() => setIsCalendarOpen(true)}
            >
              <span className="mf-date-display-text">
                {formatSelectedDate(selectedDate)}
              </span>
            </button>

            <button
              type="button"
              className="mf-date-nav-arrow"
              disabled={!nextEnabled}
              onClick={() => changeDate(1)}
              aria-label={lang === 'pt' ? 'Próximo dia' : 'Next day'}
            >
              ▸
            </button>
          </div>

          <CalendarModal
            isOpen={isCalendarOpen}
            onClose={() => setIsCalendarOpen(false)}
            selectedDate={selectedDate}
            onSelectDate={setSelectedDate}
            lang={lang}
            timezone={timezone}
            gameCounts={{}}
            disableEmptyDays={false}
          />
        </div>

        {/* Paper Filter Pills (Showing sports papers available for selected date) */}
        {validCovers.length > 0 && (
          <div className="mf-newsstand-toolbar">
            <div className="mf-newspapers-tabs">
              {validCovers.map((cover) => {
                const isActive = cover.slug === activeNewspaper;
                return (
                  <button
                    key={cover.slug}
                    type="button"
                    className={`mf-newspapers-tab mf-newspapers-tab--${cover.slug} ${
                      isActive ? 'mf-newspapers-tab--active' : ''
                    }`}
                    onClick={() => handleOpenPaperLightbox(cover.slug)}
                  >
                    <span
                      className={`mf-newspapers-tab-bullet mf-newspapers-tab-bullet--${cover.slug}`}
                    />
                    {decodeHtmlEntities(cover.name)}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Newsstand Interactive Studio Container */}
      {loading ? (
        <div className="mf-newspapers__viewer-skeleton">
          <div className="mf-newspapers__card-spinner" />
        </div>
      ) : error ? (
        <div className="mf-newspapers__error">
          <span className="mf-newspapers__error-icon">⚠️</span>
          <p>{error}</p>
          <button className="mf-newspapers__retry-btn" onClick={() => setSelectedDate(selectedDate)}>
            {lang === 'pt' ? 'Tentar novamente' : 'Try again'}
          </button>
        </div>
      ) : validCovers.length === 0 ? (
        <div className="mf-newspapers__empty">
          <span className="mf-newspapers__empty-icon">📰</span>
          <h3>{lang === 'pt' ? 'Capas indisponíveis' : 'Covers unavailable'}</h3>
          <p>{lang === 'pt' ? 'Não existem capas desportivas para a data selecionada.' : 'No sports covers available for this date.'}</p>
        </div>
      ) : (
        /* ================= Modern Sports Newsstand Grid ================= */
        <div className="mf-newsstand-grid">
          {validCovers.map((cover) => {
            const isSelected = cover.slug === activeNewspaper;

            return (
              <div
                key={cover.slug}
                className={`mf-newsstand-card mf-newsstand-card--${cover.slug} ${
                  isSelected ? 'mf-newsstand-card--selected' : ''
                }`}
                onClick={() => handleOpenPaperLightbox(cover.slug)}
              >
                {/* Paper Brand Top Banner */}
                <div className="mf-newsstand-card__header">
                  <span className="mf-newsstand-card__title">{decodeHtmlEntities(cover.name)}</span>
                </div>

                {/* Paper Image Frame */}
                <div className="mf-newsstand-card__img-wrap">
                  <img
                    src={cover.original_image || cover.image}
                    alt={cover.name}
                    className="mf-newsstand-card__img"
                    loading="lazy"
                  />

                  {/* Hover Overlay Button */}
                  <div className="mf-newsstand-card__hover-overlay">
                    <span className="mf-newsstand-card__read-btn">
                      🔍 {lang === 'pt' ? 'Abrir Leitor Interativo' : 'Open Reader'}
                    </span>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Interactive Lightbox / Reading Modal */}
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
