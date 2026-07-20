import { useState, useEffect, useRef } from 'react';
import CalendarModal from './CalendarModal';

function NewspaperCard({ c, index, lang, setActiveLightboxIndex }) {
  const [loaded, setLoaded] = useState(false);

  return (
    <div
      className={`mf-newspapers__card mf-newspapers__card--${c.slug}`}
      onClick={() => setActiveLightboxIndex(index)}
      title={lang === 'pt' ? 'Clique para abrir a capa' : 'Click to view cover'}
    >
      <div className="mf-newspapers__card-body">
        {/* Floating Glass Brand Badge */}
        <div className="mf-newspapers__brand-badge">
          <span className="mf-newspapers__brand-bullet" />
          <span className="mf-newspapers__brand-name">{c.name}</span>
        </div>

        {/* Subtle paper spine creasing effect */}
        <div className="mf-newspapers__paper-crease" />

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

        {/* Sleek hover zoom overlay */}
        <div className="mf-newspapers__card-overlay">
          <div className="mf-newspapers__glass-zoom">
            <svg
              width="20"
              height="20"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="2.5"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <circle cx="11" cy="11" r="8" />
              <line x1="21" y1="21" x2="16.65" y2="16.65" />
            </svg>
          </div>
        </div>
      </div>
    </div>
  );
}

function LightboxModal({ covers, activeIndex, setActiveIndex, onClose, lang, formatSelectedDate }) {
  const cover = covers[activeIndex];
  const [zoomLevel, setZoomLevel] = useState(0);
  const containerRef = useRef(null);
  const dragStart = useRef({ x: 0, y: 0, scrollLeft: 0, scrollTop: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const hasDragged = useRef(false);

  const clickPositionRef = useRef({ rx: 0.5, ry: 0.5 });

  // Reset zoom when cover changes
  useEffect(() => {
    setZoomLevel(0);
  }, [activeIndex]);

  // Center the image scroll position based on click coordinates when zoomed in
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    if (zoomLevel === 1) {
      // Let the DOM update first
      requestAnimationFrame(() => {
        const img = container.querySelector('.mf-lightbox__img');
        if (img) {
          const { rx, ry } = clickPositionRef.current;
          container.scrollLeft = rx * img.scrollWidth - container.clientWidth / 2;
          container.scrollTop = ry * img.scrollHeight - container.clientHeight / 2;
        }
      });
    } else {
      container.scrollLeft = 0;
      container.scrollTop = 0;
    }
  }, [zoomLevel]);

  if (!cover) return null;

  const handleImageClick = (e) => {
    e.stopPropagation();
    
    // If the user has dragged/panned, don't toggle zoom
    if (hasDragged.current) {
      return;
    }

    if (zoomLevel === 0) {
      // Capture relative click coordinates on the image
      const rect = e.currentTarget.getBoundingClientRect();
      const rx = (e.clientX - rect.left) / rect.width;
      const ry = (e.clientY - rect.top) / rect.height;
      clickPositionRef.current = { rx, ry };
      setZoomLevel(1);
    } else {
      setZoomLevel(0);
    }
  };

  const handleMouseDown = (e) => {
    if (zoomLevel === 0) return;
    if (e.button !== 0) return; // Only left-click drag
    
    const container = containerRef.current;
    if (!container) return;
    
    setIsDragging(true);
    hasDragged.current = false;
    dragStart.current = {
      x: e.clientX,
      y: e.clientY,
      scrollLeft: container.scrollLeft,
      scrollTop: container.scrollTop
    };
  };

  const handleMouseMove = (e) => {
    if (!isDragging || zoomLevel === 0) return;
    
    const container = containerRef.current;
    if (!container) return;
    
    const dx = e.clientX - dragStart.current.x;
    const dy = e.clientY - dragStart.current.y;
    
    if (Math.abs(dx) > 5 || Math.abs(dy) > 5) {
      hasDragged.current = true;
    }
    
    container.scrollLeft = dragStart.current.scrollLeft - dx;
    container.scrollTop = dragStart.current.scrollTop - dy;
  };

  const handleMouseUpOrLeave = () => {
    setIsDragging(false);
  };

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

      {activeIndex > 0 && (
        <button
          type="button"
          className="mf-lightbox__arrow mf-lightbox__arrow--left"
          disabled={isDragging}
          onClick={(e) => {
            e.stopPropagation();
            setActiveIndex(activeIndex - 1);
          }}
          aria-label={lang === 'pt' ? 'Anterior' : 'Previous'}
        >
          ◀
        </button>
      )}

      {activeIndex < covers.length - 1 && (
        <button
          type="button"
          className="mf-lightbox__arrow mf-lightbox__arrow--right"
          disabled={isDragging}
          onClick={(e) => {
            e.stopPropagation();
            setActiveIndex(activeIndex + 1);
          }}
          aria-label={lang === 'pt' ? 'Seguinte' : 'Next'}
        >
          ▶
        </button>
      )}

      <div className="mf-lightbox__content" onClick={(e) => e.stopPropagation()}>
        <div
          ref={containerRef}
          className={`mf-lightbox__img-container${zoomLevel === 1 ? ' mf-lightbox__img-container--zoomed' : ''}`}
          onMouseDown={handleMouseDown}
          onMouseMove={handleMouseMove}
          onMouseUp={handleMouseUpOrLeave}
          onMouseLeave={handleMouseUpOrLeave}
        >
          <img
            src={cover.original_image || cover.image}
            alt={cover.name}
            className={`mf-lightbox__img${zoomLevel === 1 ? ' mf-lightbox__img--zoomed' : ''}`}
            onClick={handleImageClick}
            draggable={false}
            title={
              zoomLevel === 0
                ? (lang === 'pt' ? 'Clique para aproximar' : 'Click to zoom in')
                : (lang === 'pt' ? 'Clique para afastar' : 'Click to zoom out')
            }
          />
        </div>
      </div>

      <div className="mf-lightbox__caption">
        <span className="mf-lightbox__caption-title">{cover.name}</span>
        <span className="mf-lightbox__caption-separator"> — </span>
        <span className="mf-lightbox__caption-date">{formatSelectedDate(cover.date)}</span>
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

  // Split-View Dashboard States
  const [selectedCoverIndex, setSelectedCoverIndex] = useState(0);
  const [showMagnifier, setShowMagnifier] = useState(false);
  const [magnifierPos, setMagnifierPos] = useState({ x: 0, y: 0, bgX: 0, bgY: 0 });

  // Reset selected cover index when date/covers change
  useEffect(() => {
    setSelectedCoverIndex(0);
  }, [covers]);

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
        console.error('Failed to fetch covers from API, trying static fallback:', err);
        if (allCoversData) {
          const dateCovers = allCoversData[selectedDate] || [];
          if (active) {
            setCovers(dateCovers);
            setLoading(false);
          }
        } else {
          if (active) {
            setError(lang === 'pt' ? 'Erro ao carregar capas de jornais.' : 'Failed to load newspaper covers.');
            setLoading(false);
          }
        }
      } finally {
        // Only set loading false if we successfully resolved (handled in success and static load paths)
        if (active && !allCoversData) {
          setLoading(false);
        }
      }
    }

    // Try live API first in all environments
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

  const handleMagnifierMove = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;
    
    const bgX = (x / rect.width) * 100;
    const bgY = (y / rect.height) * 100;
    
    setMagnifierPos({ x, y, bgX, bgY });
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

  const selectedCover = covers[selectedCoverIndex];

  // Add keyboard arrow keys rotation support
  useEffect(() => {
    function handleKeyDown(e) {
      if (covers.length === 0) return;
      if (e.key === 'ArrowLeft') {
        setSelectedCoverIndex((prev) => (prev - 1 + covers.length) % covers.length);
      } else if (e.key === 'ArrowRight') {
        setSelectedCoverIndex((prev) => (prev + 1) % covers.length);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [covers]);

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
        <div className="mf-newspapers__grid mf-newspapers__grid--skeleton">
          {[1, 2, 3].map((n) => (
            <div key={n} className="mf-newspapers__card mf-newspapers__card--skeleton">
              <div className="mf-newspapers__card-body">
                <div className="mf-newspapers__card-image-skeleton">
                  <div className="mf-newspapers__card-spinner" />
                </div>
              </div>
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
        <div className="mf-carousel-section">
          {/* 3D Cover Flow Carousel Container */}
          <div className="mf-carousel">
            {covers.map((c, index) => {
              // Calculate index status relative to selectedCoverIndex
              let positionClass = '';
              const diff = (index - selectedCoverIndex + covers.length) % covers.length;
              if (diff === 0) {
                positionClass = 'mf-carousel__card--center';
              } else if (diff === covers.length - 1) {
                positionClass = 'mf-carousel__card--left';
              } else if (diff === 1) {
                positionClass = 'mf-carousel__card--right';
              }

              return (
                <div
                  key={c.slug}
                  className={`mf-carousel__card ${positionClass} mf-carousel__card--${c.slug}`}
                  onClick={() => {
                    if (index === selectedCoverIndex) {
                      setActiveLightboxIndex(index);
                    } else {
                      setSelectedCoverIndex(index);
                    }
                  }}
                >
                  <div className="mf-carousel__card-img-wrap">
                    <img 
                      src={c.original_image || c.image} 
                      alt={c.name} 
                      className="mf-carousel__card-img" 
                    />
                    <div className="mf-carousel__card-spine" />
                    <div className="mf-carousel__card-brand-bar">
                      <span className={`mf-carousel__card-bullet mf-carousel__card-bullet--${c.slug}`} />
                      <span className="mf-carousel__card-brand-name">{c.name}</span>
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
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
