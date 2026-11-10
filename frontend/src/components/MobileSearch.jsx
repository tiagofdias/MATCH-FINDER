/**
 * SearchOverlay — responsive search bar that slides from the top (works on all sizes).
 * Opened via the desktop header search button, the mobile bottom bar, or ⌘K/Ctrl+K.
 */
import { useEffect, useRef } from 'react';

export default function MobileSearch({ open, value, onChange, onClose, lang = 'pt' }) {
  const overlayRef = useRef(null);
  const inputRef = useRef(null);

  // Focus input when overlay opens
  useEffect(() => {
    if (open) {
      const t = setTimeout(() => inputRef.current?.focus(), 60);
      return () => clearTimeout(t);
    }
  }, [open]);

  const tab = open ? 0 : -1;

  return (
    <div
      ref={overlayRef}
      className={`mf-search-ov ${open ? 'mf-search-ov--active' : ''}`}
      role="search"
      aria-hidden={!open}
    >
      <div className="mf-search-ov__bar">
        <button
          type="button"
          className="mf-search-ov__back"
          tabIndex={tab}
          onClick={() => {
            onChange('');
            onClose();
          }}
          aria-label={lang === 'pt' ? 'Fechar pesquisa' : 'Close search'}
        >
          ◂
        </button>
        <div className="mf-search-ov__field">
          <span className="mf-search-ov__icon" aria-hidden="true">🔍</span>
          <input
            ref={inputRef}
            type="text"
            className="mf-search-ov__input"
            tabIndex={tab}
            value={value}
            onChange={(e) => onChange(e.target.value)}
            aria-label={lang === 'pt' ? 'Procurar jogos' : 'Search matches'}
            placeholder={
              lang === 'pt' ? 'Procurar equipas, ligas ou canais…' : 'Search teams, leagues or channels…'
            }
          />
          {value && (
            <button
              type="button"
              className="mf-search-ov__clear"
              tabIndex={tab}
              // Prevent default to prevent the input from losing focus when clicking Clear
              onMouseDown={(e) => {
                e.preventDefault();
                onChange('');
              }}
              onTouchStart={(e) => {
                e.preventDefault();
                onChange('');
              }}
              onClick={(e) => {
                e.preventDefault();
                onChange('');
              }}
              aria-label={lang === 'pt' ? 'Limpar' : 'Clear'}
            >
              ✕
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
