/**
 * FilterBottomSheet — Slide-up bottom sheet modal for mobile filter categories.
 */
import { useEffect, useState } from 'react';
import { translateCompetition } from '../utils/translate';

export default function FilterBottomSheet({
  isOpen,
  onClose,
  activeChannel,
  onChannelFilter,
  matchCount,
  canalAbertoCount,
  competitions = [],
  competitionCounts = {},
  lang = 'pt',
}) {
  const [animate, setAnimate] = useState(false);

  useEffect(() => {
    if (isOpen) {
      // Delay slightly to trigger CSStransitions
      const t = setTimeout(() => setAnimate(true), 20);
      return () => clearTimeout(t);
    } else {
      setAnimate(false);
    }
  }, [isOpen]);

  if (!isOpen) return null;

  const handleClose = () => {
    setAnimate(false);
    setTimeout(onClose, 250); // wait for slide-out transition
  };

  const handleSelect = (filter) => {
    onChannelFilter(filter);
    handleClose();
  };

  const allText = lang === 'pt' ? 'Todos' : 'All';
  const openText = lang === 'pt' ? 'Canal Aberto' : 'Free-to-Air';
  const titleText = lang === 'pt' ? 'Filtros' : 'Filters';
  const categoriesText = lang === 'pt' ? 'Categorias' : 'Categories';
  const competitionsText = lang === 'pt' ? 'Competições' : 'Competitions';
  const closeText = lang === 'pt' ? 'Fechar' : 'Close';

  return (
    <div className={`filter-sheet-overlay ${animate ? 'filter-sheet-overlay--active' : ''}`} onClick={handleClose}>
      <div 
        className={`filter-sheet-panel ${animate ? 'filter-sheet-panel--active' : ''}`} 
        onClick={(e) => e.stopPropagation()}
      >
        {/* Panel Drag Handle Indicator */}
        <div className="filter-sheet-panel__handle" />

        {/* Header */}
        <div className="filter-sheet-panel__header">
          <h3 className="filter-sheet-panel__title">{titleText}</h3>
          <button className="filter-sheet-panel__close-btn" onClick={handleClose}>✕</button>
        </div>

        {/* Scrollable Content */}
        <div className="filter-sheet-panel__content">
          {/* Categories Section */}
          <div className="filter-sheet-section">
            <h4 className="filter-sheet-section__title">{categoriesText}</h4>
            <div className="filter-sheet-grid">
              <button
                className={`filter-sheet-card ${!activeChannel ? 'filter-sheet-card--active' : ''}`}
                onClick={() => handleSelect(null)}
              >
                <span className="filter-sheet-card__label">{allText}</span>
                <span className="filter-sheet-card__count">{matchCount}</span>
              </button>

              {canalAbertoCount > 0 && (
                <button
                  className={`filter-sheet-card ${activeChannel === 'CanalAberto' ? 'filter-sheet-card--active' : ''}`}
                  onClick={() => handleSelect('CanalAberto')}
                >
                  <span className="filter-sheet-card__label">{openText}</span>
                  <span className="filter-sheet-card__count">{canalAbertoCount}</span>
                </button>
              )}
            </div>
          </div>

          {/* Competitions Section */}
          {competitions.length > 0 && (
            <div className="filter-sheet-section">
              <h4 className="filter-sheet-section__title">{competitionsText}</h4>
              <div className="filter-sheet-grid">
                {competitions.map((c) => (
                  <button
                    key={c}
                    className={`filter-sheet-card ${activeChannel === c ? 'filter-sheet-card--active' : ''}`}
                    onClick={() => handleSelect(c)}
                  >
                    <span className="filter-sheet-card__label">{translateCompetition(c, lang)}</span>
                    <span className="filter-sheet-card__count">{competitionCounts[c] || 0}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer closing button */}
        <div className="filter-sheet-panel__footer">
          <button className="filter-sheet-apply-btn" onClick={handleClose}>
            {closeText}
          </button>
        </div>
      </div>
    </div>
  );
}
