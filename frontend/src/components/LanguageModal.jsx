import { useState, useEffect } from 'react';

const LANGUAGES = [
  {
    code: 'pt',
    name: 'Português',
    nativeName: 'Português (Portugal)',
    desc: 'Notícias, transmissões de TV e conteúdos em Português',
  },
  {
    code: 'en',
    name: 'English',
    nativeName: 'English (UK / US)',
    desc: 'News, TV broadcasts, and interface in English',
  },
];

export default function LanguageModal({ isOpen, onClose, lang = 'pt', onSelectLang }) {
  const [animate, setAnimate] = useState(false);

  useEffect(() => {
    if (isOpen) {
      const t = setTimeout(() => setAnimate(true), 20);
      return () => clearTimeout(t);
    }
    setAnimate(false);
  }, [isOpen]);

  if (!isOpen) return null;

  const handleClose = () => {
    setAnimate(false);
    setTimeout(onClose, 240);
  };

  const handleSelect = (code) => {
    onSelectLang(code);
    handleClose();
  };

  const title = lang === 'pt' ? 'Selecionar Idioma' : 'Select Language';

  return (
    <div
      className={`mf-sheet-overlay ${animate ? 'mf-sheet-overlay--active' : ''}`}
      onClick={handleClose}
      style={{ zIndex: 1100 }}
    >
      <div
        className={`mf-sheet mf-lang-modal ${animate ? 'mf-sheet--active' : ''}`}
        onClick={(e) => e.stopPropagation()}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        style={{ maxWidth: '440px', width: '100%', margin: '0 auto' }}
      >
        <div className="mf-sheet__handle" />
        <div className="mf-sheet__header">
          <h2 className="mf-sheet__title">{title}</h2>
          <button
            className="mf-sheet__close"
            onClick={handleClose}
            aria-label={lang === 'pt' ? 'Fechar' : 'Close'}
          >
            ✕
          </button>
        </div>

        <div className="mf-sheet__body" style={{ padding: '16px 20px 24px' }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
            {LANGUAGES.map((item) => {
              const isActive = lang === item.code;
              return (
                <button
                  key={item.code}
                  type="button"
                  onClick={() => handleSelect(item.code)}
                  className={`mf-lang-opt ${isActive ? 'mf-lang-opt--active' : ''}`}
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'space-between',
                    padding: '14px 18px',
                    borderRadius: '16px',
                    background: isActive
                      ? 'linear-gradient(135deg, rgba(62, 233, 160, 0.15) 0%, rgba(62, 233, 160, 0.05) 100%)'
                      : 'rgba(255, 255, 255, 0.03)',
                    border: isActive
                      ? '1px solid rgba(62, 233, 160, 0.4)'
                      : '1px solid rgba(255, 255, 255, 0.07)',
                    cursor: 'pointer',
                    transition: 'all 200ms ease',
                    textAlign: 'left',
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
                    <div>
                      <div
                        style={{
                          fontSize: '1.05rem',
                          fontWeight: 800,
                          color: isActive ? '#3ee9a0' : '#ffffff',
                          fontFamily: "'Outfit', sans-serif",
                        }}
                      >
                        {item.name}
                      </div>
                      <div
                        style={{
                          fontSize: '0.8rem',
                          color: 'var(--text-3, #94a3b8)',
                          marginTop: '2px',
                        }}
                      >
                        {item.desc}
                      </div>
                    </div>
                  </div>

                  {isActive && (
                    <span
                      style={{
                        fontSize: '0.75rem',
                        fontWeight: 800,
                        padding: '4px 10px',
                        borderRadius: '20px',
                        background: 'rgba(62, 233, 160, 0.2)',
                        color: '#3ee9a0',
                        border: '1px solid rgba(62, 233, 160, 0.3)',
                        textTransform: 'uppercase',
                        letterSpacing: '0.04em',
                      }}
                    >
                      {lang === 'pt' ? 'Ativo' : 'Active'}
                    </span>
                  )}
                </button>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
