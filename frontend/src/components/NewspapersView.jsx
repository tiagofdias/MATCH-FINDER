import { useState, useEffect, useRef } from 'react';
import CalendarModal from './CalendarModal';

export default function NewspapersView({ lang = 'pt', timezone, activeNewspaper = 'a-bola', onChangeNewspaper }) {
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

  // Zoom and Pan States for the inline viewer
  const [zoomLevel, setZoomLevel] = useState(0);
  const containerRef = useRef(null);
  const dragStart = useRef({ x: 0, y: 0, scrollLeft: 0, scrollTop: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const hasDragged = useRef(false);
  const clickPositionRef = useRef({ rx: 0.5, ry: 0.5 });

  // Reset zoom when cover or date changes
  useEffect(() => {
    setZoomLevel(0);
  }, [activeNewspaper, selectedDate]);

  // Center the image scroll position based on click coordinates when zoomed in
  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    if (zoomLevel === 1) {
      requestAnimationFrame(() => {
        const img = container.querySelector('.mf-newspapers__viewer-img');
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

  // Zoom/Drag Handlers for inline viewer
  const handleImageClick = (e) => {
    e.stopPropagation();
    if (hasDragged.current) return;

    if (zoomLevel === 0) {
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
    if (zoomLevel === 0 || e.button !== 0) return;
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

  // Find cover matching the activeNewspaper slug
  const activeCover = covers.find((c) => c.slug === activeNewspaper);

  // Keyboard navigation between newspapers
  useEffect(() => {
    function handleKeyDown(e) {
      if (covers.length === 0) return;
      const order = ['a-bola', 'record', 'o-jogo'];
      const currentIndex = order.indexOf(activeNewspaper);
      if (currentIndex === -1) return;

      if (e.key === 'ArrowLeft') {
        const prevIndex = (currentIndex - 1 + order.length) % order.length;
        onChangeNewspaper(order[prevIndex]);
      } else if (e.key === 'ArrowRight') {
        const nextIndex = (currentIndex + 1) % order.length;
        onChangeNewspaper(order[nextIndex]);
      }
    }
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [covers, activeNewspaper, onChangeNewspaper]);

  return (
    <div className="mf-newspapers">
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

      {/* Newspaper Top Switcher/Tabs (Visible on all, crucial for mobile) */}
      <div className="mf-newspapers-tabs">
        {[
          { slug: 'a-bola', name: 'A Bola' },
          { slug: 'record', name: 'Record' },
          { slug: 'o-jogo', name: 'O Jogo' }
        ].map((paper) => {
          const isActive = paper.slug === activeNewspaper;
          return (
            <button
              key={paper.slug}
              type="button"
              className={`mf-newspapers-tab mf-newspapers-tab--${paper.slug} ${isActive ? 'mf-newspapers-tab--active' : ''}`}
              onClick={() => onChangeNewspaper(paper.slug)}
            >
              <span className={`mf-newspapers-tab-bullet mf-newspapers-tab-bullet--${paper.slug}`} />
              {paper.name}
            </button>
          );
        })}
      </div>

      {/* Main View Area */}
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
      ) : !activeCover ? (
        <div className="mf-newspapers__empty">
          <span className="mf-newspapers__empty-icon">📰</span>
          <h3>{lang === 'pt' ? 'Capa indisponível' : 'Cover unavailable'}</h3>
          <p>
            {lang === 'pt'
              ? `A capa do jornal ${activeNewspaper === 'a-bola' ? 'A Bola' : activeNewspaper === 'record' ? 'Record' : 'O Jogo'} não está disponível para esta data.`
              : `The cover for ${activeNewspaper === 'a-bola' ? 'A Bola' : activeNewspaper === 'record' ? 'Record' : 'O Jogo'} is not available for this date.`}
          </p>
        </div>
      ) : (
        <div className="mf-newspapers__viewer">
          <div
            ref={containerRef}
            className={`mf-newspapers__viewer-img-container ${zoomLevel === 1 ? 'mf-newspapers__viewer-img-container--zoomed' : ''}`}
            onMouseDown={handleMouseDown}
            onMouseMove={handleMouseMove}
            onMouseUp={handleMouseUpOrLeave}
            onMouseLeave={handleMouseUpOrLeave}
          >
            <img
              src={activeCover.original_image || activeCover.image}
              alt={activeCover.name}
              className={`mf-newspapers__viewer-img ${zoomLevel === 1 ? 'mf-newspapers__viewer-img--zoomed' : ''}`}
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
      )}
    </div>
  );
}
