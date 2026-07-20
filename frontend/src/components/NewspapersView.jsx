import { useState, useEffect } from 'react';
import CalendarModal from './CalendarModal';

function NewspaperCard({ c, index, lang, setActiveLightboxIndex }) {
  const [loaded, setLoaded] = useState(false);

  return (
    <div className={`mf-newspapers__card mf-newspapers__card--${c.slug}`}>
      <div className="mf-newspapers__card-header">
        <span className="mf-newspapers__card-logo-bullet" />
        <h3 className="mf-newspapers__card-title">{c.name}</h3>
      </div>
      
      <div
        className="mf-newspapers__card-body"
        onClick={() => setActiveLightboxIndex(index)}
        title={lang === 'pt' ? 'Clique para ampliar' : 'Click to enlarge'}
      >
        {!loaded && (
          <div className="mf-newspapers__card-image-inner-skeleton">
            <div className="mf-newspapers__card-spinner" />
          </div>
        )}
        <img
          src={c.image}
          alt={c.name}
          className={`mf-newspapers__card-img ${loaded ? 'mf-newspapers__card-img--loaded' : 'mf-newspapers__card-img--loading'}`}
          onLoad={() => setLoaded(true)}
          loading="lazy"
        />

        <div className="mf-newspapers__card-overlay">
          <span className="mf-newspapers__zoom-icon">🔍</span>
        </div>
      </div>

      <div className="mf-newspapers__card-footer">
        <button
          type="button"
          className="mf-newspapers__action-btn"
          onClick={() => setActiveLightboxIndex(index)}
        >
          👁️ {lang === 'pt' ? 'Ver' : 'View'}
        </button>
        <a
          href={c.original_image || c.image}
          target="_blank"
          rel="noopener noreferrer"
          className="mf-newspapers__action-btn mf-newspapers__action-btn--link"
        >
          ↗️ {lang === 'pt' ? 'Original' : 'Original'}
        </a>
      </div>
    </div>
  );
}

function LightboxModal({ covers, activeIndex, setActiveIndex, onClose, lang, formatSelectedDate }) {
  const cover = covers[activeIndex];
  const [zoom, setZoom] = useState({ x: 0, y: 0, lensX: 0, lensY: 0, active: false });

  const handleMouseMove = (e) => {
    // Disable zoom lens on mobile touchscreens
    if (window.matchMedia('(hover: none)').matches) return;

    const rect = e.currentTarget.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / rect.width) * 100;
    const y = ((e.clientY - rect.top) / rect.height) * 100;
    setZoom({
      x,
      y,
      lensX: e.clientX - rect.left,
      lensY: e.clientY - rect.top,
      active: true
    });
  };

  const handleMouseLeave = () => {
    setZoom({ x: 0, y: 0, lensX: 0, lensY: 0, active: false });
  };

  useEffect(() => {
    setZoom({ x: 0, y: 0, lensX: 0, lensY: 0, active: false });
  }, [activeIndex]);

  if (!cover) return null;

  return (
    <div className="mf-lightbox" onClick={onClose}>
      <button
        type="button"
        className="mf-lightbox__close"
        onClick={onClose}
        aria-label={lang === 'pt' ? 'Fechar' : 'Close'}
      >
        ✕
      </button>

      <div className="mf-lightbox__content" onClick={(e) => e.stopPropagation()}>
        {activeIndex > 0 && (
          <button
            type="button"
            className="mf-lightbox__arrow mf-lightbox__arrow--left"
            onClick={() => setActiveIndex(activeIndex - 1)}
            aria-label={lang === 'pt' ? 'Anterior' : 'Previous'}
          >
            ◀
          </button>
        )}

        <div className="mf-lightbox__img-container">
          <div
            className="mf-lightbox__img-wrapper"
            onMouseMove={handleMouseMove}
            onMouseLeave={handleMouseLeave}
          >
            <img
              src={cover.original_image || cover.image}
              alt={cover.name}
              className="mf-lightbox__img"
            />
            {zoom.active && (
              <div
                className="mf-lightbox__zoom-lens"
                style={{
                  left: `${zoom.lensX}px`,
                  top: `${zoom.lensY}px`,
                  backgroundImage: `url(${cover.original_image || cover.image})`,
                  backgroundPosition: `${zoom.x}% ${zoom.y}%`,
                }}
              />
            )}
          </div>
        </div>

        {activeIndex < covers.length - 1 && (
          <button
            type="button"
            className="mf-lightbox__arrow mf-lightbox__arrow--right"
            onClick={() => setActiveIndex(activeIndex + 1)}
            aria-label={lang === 'pt' ? 'Seguinte' : 'Next'}
          >
            ▶
          </button>
        )}
      </div>

      <div className="mf-lightbox__caption">
        <h4 className="mf-lightbox__caption-title">{cover.name}</h4>
        <p className="mf-lightbox__caption-date">{formatSelectedDate(cover.date)}</p>
      </div>
    </div>
  );
}

export default function NewspapersView({ lang = 'pt', timezone }) {
  const [selectedDate, setSelectedDate] = useState(() => {
    // Default to today's date in local time zone
    const now = new Date();
    const year = now.getFullYear();
    const month = String(now.getMonth() + 1).padStart(2, '0');
    const day = String(now.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  });

  const [covers, setCovers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [activeLightboxIndex, setActiveLightboxIndex] = useState(null);
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);
  const [allCoversData, setAllCoversData] = useState(null);
  const [staticLoadFailed, setStaticLoadFailed] = useState(false);

  // Load static newspapers database once at startup (for serverless/Jamstack deployment)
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
        console.error('Failed to fetch covers:', err);
        if (active) {
          setError(lang === 'pt' ? 'Erro ao carregar capas de jornais.' : 'Failed to load newspaper covers.');
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    }

    if (allCoversData) {
      // Use cached static data
      const dateCovers = allCoversData[selectedDate] || [];
      setCovers(dateCovers);
      setLoading(false);
      setError(null);
    } else if (staticLoadFailed) {
      // Fall back to runtime API
      fetchCovers();
    } else {
      setLoading(true);
    }

    return () => {
      active = false;
    };
  }, [selectedDate, lang, allCoversData, staticLoadFailed]);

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
      const cellTime = d.getTime();
      const todayTime = new Date(todayStr).getTime();
      const diffTime = todayTime - cellTime;
      return diffTime <= 30 * 24 * 60 * 60 * 1000;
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
      const nextDateStr = `${year}-${month}-${day}`;
      return nextDateStr <= todayStr;
    } catch {
      return false;
    }
  })();

  return (
    <div className="mf-newspapers">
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

      {loading ? (
        <div className="mf-newspapers__grid">
          {[1, 2, 3].map((n) => (
            <div key={n} className="mf-newspapers__card mf-newspapers__card--skeleton">
              <div className="mf-newspapers__card-header-skeleton" />
              <div className="mf-newspapers__card-image-skeleton">
                <div className="mf-newspapers__card-spinner" />
              </div>
              <div className="mf-newspapers__card-footer-skeleton" />
            </div>
          ))}
        </div>
      ) : error ? (
        <div className="mf-newspapers__error">
          <span className="mf-newspapers__error-icon">⚠️</span>
          <p>{error}</p>
          <button className="mf-newspapers__retry-btn" onClick={() => setSelectedDate(selectedDate)}>
            {lang === 'pt' ? 'Tentar novamente' : 'Try again'}
          </button>
        </div>
      ) : covers.length === 0 ? (
        <div className="mf-newspapers__empty">
          <span className="mf-newspapers__empty-icon">📰</span>
          <h3>{lang === 'pt' ? 'Capas indisponíveis' : 'Covers unavailable'}</h3>
          <p>
            {lang === 'pt'
              ? 'Não foram encontradas capas desportivas para esta data.'
              : 'No sports newspaper covers were found for this date.'}
          </p>
        </div>
      ) : (
        <div className="mf-newspapers__grid">
          {covers.map((c, index) => (
            <NewspaperCard
              key={c.slug}
              c={c}
              index={index}
              lang={lang}
              setActiveLightboxIndex={setActiveLightboxIndex}
            />
          ))}
        </div>
      )}

      {/* Lightbox Modal overlay */}
      {activeLightboxIndex !== null && (
        <LightboxModal
          covers={covers}
          activeIndex={activeLightboxIndex}
          setActiveIndex={setActiveLightboxIndex}
          onClose={() => setActiveLightboxIndex(null)}
          lang={lang}
          formatSelectedDate={formatSelectedDate}
        />
      )}
    </div>
  );
}
