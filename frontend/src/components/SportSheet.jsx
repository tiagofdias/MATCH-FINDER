/**
 * SportSheet — sport picker sheet (no horizontal swiping) with a gender toggle.
 * Opened from the mobile sport-picker button.
 */
import { useEffect, useState } from 'react';
import { SPORT_ICONS } from './SportTabs';
import { sportLabel } from '../utils/translate';
import GenderToggle from './GenderToggle';

export default function SportSheet({
  isOpen,
  onClose,
  sports,
  activeSport,
  onSelectSport,
  genders,
  activeGender,
  onSelectGender,
  lang = 'pt',
}) {
  const [animate, setAnimate] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const t = setTimeout(() => setAnimate(true), 20);
      return () => clearTimeout(t);
    }
    setAnimate(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const close = () => {
    setAnimate(false);
    setTimeout(onClose, 260);
  };
  const pick = (sport) => {
    onSelectSport(sport);
    close();
  };
  const title = lang === 'pt' ? 'Desportos' : 'Sports';

  return (
    <div className={`mf-sheet-overlay ${animate ? 'mf-sheet-overlay--active' : ''}`} onClick={close}>
      <div
        className={`mf-sheet ${animate ? 'mf-sheet--active' : ''}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
      >
        <div className="mf-sheet__handle" />
        <div className="mf-sheet__header">
          <h2 className="mf-sheet__title">{title}</h2>
          <button className="mf-sheet__close" onClick={close} aria-label={lang === 'pt' ? 'Fechar' : 'Close'}>
            ✕
          </button>
        </div>
        <div className="mf-sheet__body">
          <GenderToggle genders={genders} active={activeGender} onSelect={onSelectGender} lang={lang} />
          {sports.length === 0 ? (
            <p className="mf-sheet__empty">
              {lang === 'pt'
                ? 'Sem jogos deste género de momento.'
                : 'No matches in this category right now.'}
            </p>
          ) : (
            <div className="mf-sheet__grid">
              {sports.map((sport) => {
                const isActive = sport === activeSport;
                return (
                  <button
                    key={sport}
                    className={`mf-sheet__card ${isActive ? 'mf-sheet__card--active' : ''}`}
                    onClick={() => pick(sport)}
                    aria-pressed={isActive}
                  >
                    <span className="mf-sheet__card-label">
                      <span aria-hidden="true" style={{ marginRight: 8 }}>
                        {SPORT_ICONS[sport] || '🏆'}
                      </span>
                      {sportLabel(sport, lang)}
                    </span>
                  </button>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
