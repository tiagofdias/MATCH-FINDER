import { useState, useEffect } from 'react';

export default function NewspapersView({ lang = 'pt' }) {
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

    fetchCovers();
    return () => {
      active = false;
    };
  }, [selectedDate, lang]);

  const changeDate = (days) => {
    const current = new Date(selectedDate);
    current.setDate(current.getDate() + days);
    const year = current.getFullYear();
    const month = String(current.getMonth() + 1).padStart(2, '0');
    const day = String(current.getDate()).padStart(2, '0');
    setSelectedDate(`${year}-${month}-${day}`);
  };

  const formatDate = (dateStr) => {
    try {
      const parts = dateStr.split('-');
      const d = new Date(parts[0], parts[1] - 1, parts[2]);
      return d.toLocaleDateString(lang === 'pt' ? 'pt-PT' : 'en-US', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    } catch {
      return dateStr;
    }
  };

  return (
    <div className="mf-newspapers">
      <div className="mf-newspapers__toolbar">
        <button
          className="mf-newspapers__date-btn"
          onClick={() => changeDate(-1)}
          aria-label={lang === 'pt' ? 'Dia anterior' : 'Previous day'}
        >
          ◀
        </button>

        <div className="mf-newspapers__date-picker-wrapper">
          <input
            type="date"
            value={selectedDate}
            onChange={(e) => setSelectedDate(e.target.value)}
            className="mf-newspapers__date-input"
            aria-label={lang === 'pt' ? 'Escolher data' : 'Select date'}
          />
          <span className="mf-newspapers__date-display">
            {formatDate(selectedDate)}
          </span>
        </div>

        <button
          className="mf-newspapers__date-btn"
          onClick={() => changeDate(1)}
          aria-label={lang === 'pt' ? 'Dia seguinte' : 'Next day'}
        >
          ▶
        </button>
      </div>

      {loading ? (
        <div className="mf-newspapers__grid">
          {[1, 2, 3].map((n) => (
            <div key={n} className="mf-newspapers__card mf-newspapers__card--skeleton">
              <div className="mf-newspapers__card-header-skeleton" />
              <div className="mf-newspapers__card-image-skeleton" />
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
            <div key={c.slug} className={`mf-newspapers__card mf-newspapers__card--${c.slug}`}>
              <div className="mf-newspapers__card-header">
                <span className="mf-newspapers__card-logo-bullet" />
                <h3 className="mf-newspapers__card-title">{c.name}</h3>
              </div>
              
              <div
                className="mf-newspapers__card-body"
                onClick={() => setActiveLightboxIndex(index)}
                title={lang === 'pt' ? 'Clique para ampliar' : 'Click to enlarge'}
              >
                <img src={c.image} alt={c.name} className="mf-newspapers__card-img" loading="lazy" />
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
          ))}
        </div>
      )}

      {/* Lightbox Modal overlay */}
      {activeLightboxIndex !== null && covers[activeLightboxIndex] && (
        <div className="mf-lightbox" onClick={() => setActiveLightboxIndex(null)}>
          <button
            type="button"
            className="mf-lightbox__close"
            onClick={() => setActiveLightboxIndex(null)}
            aria-label={lang === 'pt' ? 'Fechar' : 'Close'}
          >
            ✕
          </button>

          <div className="mf-lightbox__content" onClick={(e) => e.stopPropagation()}>
            {activeLightboxIndex > 0 && (
              <button
                type="button"
                className="mf-lightbox__arrow mf-lightbox__arrow--left"
                onClick={() => setActiveLightboxIndex(activeLightboxIndex - 1)}
                aria-label={lang === 'pt' ? 'Anterior' : 'Previous'}
              >
                ◀
              </button>
            )}

            <div className="mf-lightbox__img-container">
              <img
                src={covers[activeLightboxIndex].original_image || covers[activeLightboxIndex].image}
                alt={covers[activeLightboxIndex].name}
                className="mf-lightbox__img"
              />
            </div>

            {activeLightboxIndex < covers.length - 1 && (
              <button
                type="button"
                className="mf-lightbox__arrow mf-lightbox__arrow--right"
                onClick={() => setActiveLightboxIndex(activeLightboxIndex + 1)}
                aria-label={lang === 'pt' ? 'Seguinte' : 'Next'}
              >
                ▶
              </button>
            )}
          </div>

          <div className="mf-lightbox__caption">
            <h4 className="mf-lightbox__caption-title">{covers[activeLightboxIndex].name}</h4>
            <p className="mf-lightbox__caption-date">{formatDate(covers[activeLightboxIndex].date)}</p>
          </div>
        </div>
      )}
    </div>
  );
}
