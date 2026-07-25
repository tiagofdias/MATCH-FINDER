import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import { COUNTRY_META, getCountryName } from '../utils/newspaperConstants';

const NEWSPAPERS = [
  // Portuguese Sports
  { slug: 'a-bola', name: 'A Bola' },
  { slug: 'record', name: 'Record' },
  { slug: 'o-jogo', name: 'O Jogo' },
  // International Sports — Spain
  { slug: 'marca', name: 'Marca' },
  { slug: 'as', name: 'AS' },
  { slug: 'mundo-deportivo', name: 'Mundo Deportivo' },
  { slug: 'sport', name: 'SPORT' },
  { slug: 'superdeporte', name: 'Superdeporte' },
  { slug: 'l-esportiu', name: "L'Esportiu" },
  // International Sports — Italy
  { slug: 'gazzetta-dello-sport', name: 'La Gazzetta dello Sport' },
  { slug: 'corriere-dello-sport', name: 'Corriere dello Sport' },
  { slug: 'tuttosport', name: 'Tuttosport' },
  // International Sports — France
  { slug: 'l-equipe', name: "L'Équipe" },
  // Portuguese National
  { slug: 'correio-da-manha', name: 'Correio da Manhã' },
  { slug: 'jornal-de-noticias', name: 'Jornal de Notícias' },
  { slug: 'publico', name: 'Público' },
  { slug: 'diario-de-noticias', name: 'Diário de Notícias' },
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

export default function NewspaperLightbox({
  isOpen,
  onClose,
  covers = [],
  activeNewspaper = 'a-bola',
  onChangeNewspaper,
  selectedDate,
  formattedDate,
  onChangeDate,
  prevDateEnabled = true,
  nextDateEnabled = true,
  onOpenCalendar,
  lang = 'pt',
}) {
  const [scale, setScale] = useState(1.0);
  const [position, setPosition] = useState({ x: 0, y: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [fitMode, setFitMode] = useState('fit'); // Default to 'fit' (Adjusted to screen)
  const [isDropdownOpen, setIsDropdownOpen] = useState(false);

  const containerRef = useRef(null);
  const imgRef = useRef(null);
  const dropdownRef = useRef(null);
  const dragStartRef = useRef({ x: 0, y: 0 });
  const posStartRef = useRef({ x: 0, y: 0 });
  const touchStartDistRef = useRef(null);
  const touchStartScaleRef = useRef(1.0);

  const availableCovers = (covers || []).filter((c) => c && (c.image || c.original_image));
  const activeCover = availableCovers.find((c) => c.slug === activeNewspaper) || availableCovers[0];

  // Always default to Fit to Screen when active newspaper, date, or lightbox open state changes!
  useEffect(() => {
    if (isOpen) {
      setScale(1.0);
      setPosition({ x: 0, y: 0 });
      setFitMode('fit');
      setIsDropdownOpen(false);
    }
  }, [activeNewspaper, selectedDate, isOpen]);

  // Close dropdown menu when clicking outside
  useEffect(() => {
    function handleClickOutside(e) {
      if (dropdownRef.current && !dropdownRef.current.contains(e.target)) {
        setIsDropdownOpen(false);
      }
    }
    if (isDropdownOpen) {
      document.addEventListener('mousedown', handleClickOutside);
    }
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isDropdownOpen]);

  // Lock body scroll when lightbox is open
  useEffect(() => {
    if (isOpen) {
      document.body.style.overflow = 'hidden';
    } else {
      document.body.style.overflow = '';
    }
    return () => {
      document.body.style.overflow = '';
    };
  }, [isOpen]);

  // Keyboard navigation & controls
  useEffect(() => {
    if (!isOpen || availableCovers.length === 0) return;

    function handleKeyDown(e) {
      if (e.key === 'Escape') {
        if (isDropdownOpen) {
          setIsDropdownOpen(false);
        } else {
          onClose();
        }
        return;
      }

      const currentIndex = availableCovers.findIndex((p) => p.slug === activeNewspaper);
      if (currentIndex === -1) return;

      if (e.key === 'ArrowLeft') {
        e.preventDefault();
        const prevIndex = (currentIndex - 1 + availableCovers.length) % availableCovers.length;
        onChangeNewspaper(availableCovers[prevIndex].slug);
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        const nextIndex = (currentIndex + 1) % availableCovers.length;
        onChangeNewspaper(availableCovers[nextIndex].slug);
      } else if (e.key === 'PageUp' || e.key === '[') {
        e.preventDefault();
        if (prevDateEnabled && onChangeDate) onChangeDate(-1);
      } else if (e.key === 'PageDown' || e.key === ']') {
        e.preventDefault();
        if (nextDateEnabled && onChangeDate) onChangeDate(1);
      } else if (e.key === '+' || e.key === '=') {
        e.preventDefault();
        handleZoomIn();
      } else if (e.key === '-') {
        e.preventDefault();
        handleZoomOut();
      } else if (e.key === '0') {
        e.preventDefault();
        handleResetZoom();
      }
    }

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, isDropdownOpen, activeNewspaper, availableCovers, onChangeNewspaper, onClose, prevDateEnabled, nextDateEnabled, onChangeDate]);

  // Mouse wheel zoom logic
  const handleWheel = useCallback(
    (e) => {
      if (!isOpen) return;
      e.preventDefault();
      const zoomFactor = e.deltaY < 0 ? 1.15 : 0.87;
      setScale((prevScale) => {
        const nextScale = Math.min(Math.max(prevScale * zoomFactor, 0.6), 4.5);
        if (nextScale <= 1.05) {
          setPosition({ x: 0, y: 0 });
          setFitMode('fit');
        } else {
          setFitMode('actual');
        }
        return nextScale;
      });
    },
    [isOpen]
  );

  // Attach non-passive wheel event listener to container
  useEffect(() => {
    const el = containerRef.current;
    if (!el || !isOpen) return;

    el.addEventListener('wheel', handleWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', handleWheel);
    };
  }, [isOpen, handleWheel]);

  // Zoom controls
  const handleZoomIn = () => {
    setScale((prev) => Math.min(prev + 0.3, 4.0));
    setFitMode('actual');
  };

  const handleZoomOut = () => {
    setScale((prev) => Math.max(prev - 0.3, 0.6));
    if (scale <= 1.2) {
        setPosition({ x: 0, y: 0 });
        setFitMode('fit');
    }
  };

  const handleResetZoom = () => {
    setScale(1.0);
    setPosition({ x: 0, y: 0 });
    setFitMode('fit');
  };

  const toggleFitMode = () => {
    if (fitMode === 'fit') {
      setScale(2.0);
      setPosition({ x: 0, y: 0 });
      setFitMode('actual');
    } else {
      setScale(1.0);
      setPosition({ x: 0, y: 0 });
      setFitMode('fit');
    }
  };

  // Drag handlers (Mouse)
  const handleMouseDown = (e) => {
    if (e.button !== 0) return; // Left click only
    setIsDragging(true);
    dragStartRef.current = { x: e.clientX, y: e.clientY };
    posStartRef.current = { ...position };
  };

  const handleMouseMove = (e) => {
    if (!isDragging) return;
    const dx = e.clientX - dragStartRef.current.x;
    const dy = e.clientY - dragStartRef.current.y;
    setPosition({
      x: posStartRef.current.x + dx,
      y: posStartRef.current.y + dy,
    });
  };

  const handleMouseUpOrLeave = () => {
    setIsDragging(false);
  };

  // Touch handlers (Mobile Pinch & Pan)
  const getTouchDistance = (touches) => {
    const dx = touches[0].clientX - touches[1].clientX;
    const dy = touches[0].clientY - touches[1].clientY;
    return Math.sqrt(dx * dx + dy * dy);
  };

  const handleTouchStart = (e) => {
    if (e.touches.length === 1) {
      setIsDragging(true);
      dragStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
      posStartRef.current = { ...position };
    } else if (e.touches.length === 2) {
      setIsDragging(false);
      touchStartDistRef.current = getTouchDistance(e.touches);
      touchStartScaleRef.current = scale;
    }
  };

  const handleTouchMove = (e) => {
    if (e.touches.length === 1 && isDragging) {
      const dx = e.touches[0].clientX - dragStartRef.current.x;
      const dy = e.touches[0].clientY - dragStartRef.current.y;
      setPosition({
        x: posStartRef.current.x + dx,
        y: posStartRef.current.y + dy,
      });
    } else if (e.touches.length === 2 && touchStartDistRef.current) {
      const dist = getTouchDistance(e.touches);
      const factor = dist / touchStartDistRef.current;
      const nextScale = Math.min(Math.max(touchStartScaleRef.current * factor, 0.6), 4.5);
      setScale(nextScale);
      if (nextScale > 1.05) setFitMode('actual');
    }
  };

  const handleTouchEnd = () => {
    if (isDragging && scale <= 1.05) {
      const dx = position.x - posStartRef.current.x;
      if (dx < -50 && nextPaper) {
        onChangeNewspaper(nextPaper.slug);
      } else if (dx > 50 && prevPaper) {
        onChangeNewspaper(prevPaper.slug);
      }
    }
    setIsDragging(false);
    touchStartDistRef.current = null;
  };

  const coversByCountryInDropdown = useMemo(() => {
    const map = {};
    for (const c of availableCovers) {
      const code = c.country || 'PT';
      if (!map[code]) map[code] = [];
      map[code].push(c);
    }
    return map;
  }, [availableCovers]);

  const sortedDropdownCountryCodes = useMemo(() => {
    return Object.keys(coversByCountryInDropdown).sort((codeA, codeB) => {
      if (codeA === 'PT') return -1;
      if (codeB === 'PT') return 1;
      const nameA = lang === 'pt' ? COUNTRY_META[codeA]?.namePt : COUNTRY_META[codeA]?.nameEn;
      const nameB = lang === 'pt' ? COUNTRY_META[codeB]?.namePt : COUNTRY_META[codeB]?.nameEn;
      return (nameA || codeA).localeCompare(nameB || codeB, lang);
    });
  }, [coversByCountryInDropdown, lang]);

  const orderedCovers = useMemo(() => {
    const list = [];
    for (const code of sortedDropdownCountryCodes) {
      const papers = coversByCountryInDropdown[code] || [];
      for (const p of papers) {
        list.push(p);
      }
    }
    return list.length > 0 ? list : availableCovers;
  }, [sortedDropdownCountryCodes, coversByCountryInDropdown, availableCovers]);

  if (!isOpen) return null;

  const paperIndex = orderedCovers.findIndex((p) => p.slug === (activeCover ? activeCover.slug : activeNewspaper));
  const prevPaper = orderedCovers.length > 0 ? orderedCovers[(paperIndex - 1 + orderedCovers.length) % orderedCovers.length] : null;
  const nextPaper = orderedCovers.length > 0 ? orderedCovers[(paperIndex + 1) % orderedCovers.length] : null;

  const imageSrc = activeCover ? activeCover.original_image || activeCover.image : null;

  return (
    <div className="mf-lightbox-overlay" role="dialog" aria-modal="true">
      {/* Lightbox Header / Toolbar */}
      <header className="mf-lightbox-header">
        {/* Left: Compact Newspaper Selector Dropdown */}
        <div className="mf-lightbox-header__left" ref={dropdownRef}>
          <div className="mf-lightbox-paper-selector">
            <button
              type="button"
              className="mf-lightbox-paper-btn"
              onClick={(e) => {
                e.stopPropagation();
                setIsDropdownOpen(!isDropdownOpen);
              }}
            >
              <span className="mf-lightbox-paper-icon">📰</span>
              <span className="mf-lightbox-paper-name">
                {activeCover ? decodeHtmlEntities(activeCover.name) : 'Jornal'}
              </span>
              <span className={`mf-lightbox-paper-chevron ${isDropdownOpen ? 'mf-lightbox-paper-chevron--open' : ''}`}>
                ▾
              </span>
            </button>

            {isDropdownOpen && (
              <div className="mf-lightbox-dropdown-menu">
                <div className="mf-lightbox-dropdown-topbar">
                  <span className="mf-lightbox-dropdown-title">
                    {lang === 'pt' ? 'Selecionar Jornal' : 'Select Newspaper'} ({availableCovers.length})
                  </span>
                  <button
                    type="button"
                    className="mf-lightbox-dropdown-close"
                    onClick={(e) => {
                      e.stopPropagation();
                      setIsDropdownOpen(false);
                    }}
                  >
                    ✕
                  </button>
                </div>
                <div className="mf-lightbox-dropdown-list">
                  {sortedDropdownCountryCodes.map((code) => {
                    const countryName = getCountryName(code, lang);
                    const papers = coversByCountryInDropdown[code] || [];
                    return (
                      <div key={code} className="mf-lightbox-dropdown-group">
                        <div className="mf-lightbox-dropdown-group-header">
                          {countryName} ({papers.length})
                        </div>
                        {papers.map((paper) => {
                          const isActive = paper.slug === (activeCover ? activeCover.slug : activeNewspaper);
                          const displayName = decodeHtmlEntities(paper.name);
                          return (
                            <button
                              key={paper.slug}
                              type="button"
                              className={`mf-lightbox-dropdown-item ${isActive ? 'mf-lightbox-dropdown-item--active' : ''}`}
                              onClick={(e) => {
                                e.stopPropagation();
                                onChangeNewspaper(paper.slug);
                                setIsDropdownOpen(false);
                              }}
                            >
                              <span className="mf-lightbox-dropdown-item-name">{displayName}</span>
                              {isActive && <span className="mf-lightbox-dropdown-item-check">✓</span>}
                            </button>
                          );
                        })}
                      </div>
                    );
                  })}
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Right Controls */}
        <div className="mf-lightbox-header__right">
          {/* Date Navigator inside Lightbox (Right Aligned) */}
          <div className="mf-lightbox-date-navigator">
            <button
              type="button"
              className="mf-lightbox-date-arrow"
              disabled={!prevDateEnabled}
              onClick={() => onChangeDate && onChangeDate(-1)}
              title={lang === 'pt' ? 'Dia anterior' : 'Previous day'}
              aria-label={lang === 'pt' ? 'Dia anterior' : 'Previous day'}
            >
              ◂
            </button>

            <button
              type="button"
              className="mf-lightbox-date-btn"
              onClick={onOpenCalendar}
              title={lang === 'pt' ? 'Abrir calendário' : 'Open calendar'}
            >
              <span className="mf-lightbox-date-text">
                {formattedDate || selectedDate}
              </span>
            </button>

            <button
              type="button"
              className="mf-lightbox-date-arrow"
              disabled={!nextDateEnabled}
              onClick={() => onChangeDate && onChangeDate(1)}
              title={lang === 'pt' ? 'Próximo dia' : 'Next day'}
              aria-label={lang === 'pt' ? 'Próximo dia' : 'Next day'}
            >
              ▸
            </button>
          </div>

          {/* Zoom Toggle */}
          <button
            type="button"
            className="mf-lightbox-btn mf-lightbox-btn--toggle"
            onClick={toggleFitMode}
            title={
              fitMode === 'fit'
                ? lang === 'pt' ? 'Zoom / Leitura' : 'Zoom'
                : lang === 'pt' ? 'Ajustar ao ecrã' : 'Fit to screen'
            }
          >
            {fitMode === 'fit'
              ? 'Zoom'
              : lang === 'pt' ? 'Ajustar' : 'Fit'}
          </button>

          {/* Zoom In/Out Buttons */}
          <div className="mf-lightbox-zoom-group">
            <button
              type="button"
              className="mf-lightbox-btn"
              onClick={handleZoomOut}
              title={lang === 'pt' ? 'Reduzir' : 'Zoom out'}
            >
              −
            </button>
            <span className="mf-lightbox-scale-indicator">{Math.round(scale * 100)}%</span>
            <button
              type="button"
              className="mf-lightbox-btn"
              onClick={handleZoomIn}
              title={lang === 'pt' ? 'Ampliar' : 'Zoom in'}
            >
              +
            </button>
          </div>

          {/* Close button */}
          <button
            type="button"
            className="mf-lightbox-close"
            onClick={onClose}
            aria-label={lang === 'pt' ? 'Fechar' : 'Close'}
          >
            ✕
          </button>
        </div>
      </header>

      {/* Main Canvas Viewer */}
      <div
        ref={containerRef}
        className={`mf-lightbox-canvas ${isDragging ? 'mf-lightbox-canvas--dragging' : ''}`}
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUpOrLeave}
        onMouseLeave={handleMouseUpOrLeave}
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        onDoubleClick={toggleFitMode}
      >
        {/* Floating Side Nav Arrow Left */}
        {prevPaper && availableCovers.length > 1 && (
          <button
            type="button"
            className="mf-lightbox-nav-arrow mf-lightbox-nav-arrow--left"
            onClick={(e) => {
              e.stopPropagation();
              onChangeNewspaper(prevPaper.slug);
            }}
            onDoubleClick={(e) => e.stopPropagation()}
            title={`${lang === 'pt' ? 'Anterior' : 'Previous'}: ${prevPaper.name} (←)`}
          >
            ‹
          </button>
        )}

        {/* Floating Side Nav Arrow Right */}
        {nextPaper && availableCovers.length > 1 && (
          <button
            type="button"
            className="mf-lightbox-nav-arrow mf-lightbox-nav-arrow--right"
            onClick={(e) => {
              e.stopPropagation();
              onChangeNewspaper(nextPaper.slug);
            }}
            onDoubleClick={(e) => e.stopPropagation()}
            title={`${lang === 'pt' ? 'Próximo' : 'Next'}: ${nextPaper.name} (→)`}
          >
            ›
          </button>
        )}

        {/* High Resolution Newspaper Image */}
        {imageSrc ? (
          <img
            ref={imgRef}
            src={imageSrc}
            alt={activeCover ? activeCover.name : 'Capa de Jornal'}
            className="mf-lightbox-img"
            referrerPolicy="no-referrer"
            style={{
              transform: `translate(${position.x}px, ${position.y}px) scale(${scale})`,
              cursor: isDragging ? 'grabbing' : scale > 1 ? 'grab' : 'zoom-in',
            }}
            draggable={false}
            onDoubleClick={(e) => {
              e.stopPropagation();
              toggleFitMode();
            }}
          />
        ) : (
          <div className="mf-lightbox-empty">
            <span>📰</span>
            <p>{lang === 'pt' ? 'Capa indisponível para esta data' : 'Cover unavailable for this date'}</p>
          </div>
        )}
      </div>

      {/* Bottom Hint Footer */}
      <footer className="mf-lightbox-footer">
        <span className="mf-lightbox-hint">
          💡 {lang === 'pt'
            ? 'Usa os botões ◂/▸ para mudar de data · Teclas ←/→ para mudar de jornal · Arrasta para navegar'
            : 'Use ◂/▸ to change date · ←/→ arrow keys to switch paper · Drag to pan'}
        </span>
      </footer>
    </div>
  );
}
