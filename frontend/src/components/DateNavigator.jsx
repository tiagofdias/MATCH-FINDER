import React, { useState } from 'react';
import CalendarModal from './CalendarModal';

/**
 * Format selected date (YYYY-MM-DD) into a friendly label like "Hoje, 26 de Julho"
 */
function formatSelectedDate(dateStr, lang = 'pt', timezone) {
  if (!dateStr) return '';
  if (dateStr === 'upcoming') {
    return lang === 'pt' ? 'Futuros' : 'Future';
  }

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
    // long weekday name capitalized (e.g. "Domingo", "Segunda-feira")
    let weekday = localDate.toLocaleDateString(lang === 'pt' ? 'pt-PT' : 'en-US', { weekday: 'long' });
    weekday = weekday.replace(/-feira/gi, '');
    prefix = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  }

  // long day and month (e.g. "26 de Julho" or "July 26")
  const dayAndMonth = localDate.toLocaleDateString(lang === 'pt' ? 'pt-PT' : 'en-US', { day: 'numeric', month: 'long' });

  return `${prefix}, ${dayAndMonth}`;
}

export default function DateNavigator({
  dates,
  selectedDate,
  onSelectDate,
  lang = 'pt',
  timezone,
  gameCounts = {},
  itemType = 'matches',
}) {
  const [isCalendarOpen, setIsCalendarOpen] = useState(false);

  const currentIndex = dates.indexOf(selectedDate);
  const prevEnabled = currentIndex > 0;
  const nextEnabled = currentIndex !== -1 && currentIndex < dates.length - 1;

  const handlePrev = () => {
    if (prevEnabled) {
      onSelectDate(dates[currentIndex - 1]);
    }
  };

  const handleNext = () => {
    if (nextEnabled) {
      onSelectDate(dates[currentIndex + 1]);
    }
  };

  const displayLabel = formatSelectedDate(selectedDate, lang, timezone);
  const currentCount = gameCounts[selectedDate] || 0;

  let countLabel = '';
  if (itemType === 'newspapers') {
    const countSuffixPT = currentCount === 1 ? '1 jornal' : `${currentCount} jornais`;
    const countSuffixEN = currentCount === 1 ? '1 newspaper' : `${currentCount} newspapers`;
    countLabel = lang === 'pt' ? countSuffixPT : countSuffixEN;
  } else {
    const countSuffixPT = currentCount === 1 ? '1 jogo' : `${currentCount} jogos`;
    const countSuffixEN = currentCount === 1 ? '1 match' : `${currentCount} matches`;
    countLabel = lang === 'pt' ? countSuffixPT : countSuffixEN;
  }

  return (
    <div className="mf-date-navigator-container">
      <div className="mf-date-navigator">
        <button
          type="button"
          className="mf-date-nav-arrow"
          disabled={!prevEnabled}
          onClick={handlePrev}
          aria-label={lang === 'pt' ? 'Dia anterior' : 'Previous day'}
        >
          ◂
        </button>

        <button
          type="button"
          className="mf-date-display-btn"
          onClick={() => setIsCalendarOpen(true)}
        >
          <span className="mf-date-display-text">{displayLabel}</span>
          <span className="mf-date-display-sep">•</span>
          <span className="mf-date-display-count">{countLabel}</span>
        </button>

        <button
          type="button"
          className="mf-date-nav-arrow"
          disabled={!nextEnabled}
          onClick={handleNext}
          aria-label={lang === 'pt' ? 'Próximo dia' : 'Next day'}
        >
          ▸
        </button>
      </div>

      <div className="mf-date-strip" aria-label={lang === 'pt' ? 'Selecionar dia' : 'Select day'}>
        {dates.filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).slice(Math.max(0, currentIndex - 2), Math.max(0, currentIndex - 2) + 7).map(date => {
          const day = new Date(`${date}T12:00:00`);
          return <button type="button" key={date} onClick={() => onSelectDate(date)}
            className={`mf-date-tile ${date === selectedDate ? 'is-selected' : ''}`}
            aria-pressed={date === selectedDate} aria-label={day.toLocaleDateString(lang === 'pt' ? 'pt-PT' : 'en-GB', { dateStyle: 'full' })}>
            <span>{day.toLocaleDateString(lang === 'pt' ? 'pt-PT' : 'en-GB', { weekday: 'short' }).replace('.', '')}</span>
            <strong>{day.getDate()}</strong>
            <small>{gameCounts[date] || 0} {lang === 'pt' ? (itemType === 'newspapers' ? 'jornais' : 'jogos') : (itemType === 'newspapers' ? 'papers' : 'matches')}</small>
          </button>;
        })}
      </div>

      <CalendarModal
        isOpen={isCalendarOpen}
        onClose={() => setIsCalendarOpen(false)}
        selectedDate={selectedDate}
        onSelectDate={onSelectDate}
        lang={lang}
        timezone={timezone}
        gameCounts={gameCounts}
        disableEmptyDays={itemType === 'matches'}
      />
    </div>
  );
}
