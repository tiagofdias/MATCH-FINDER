import React from 'react';

/**
 * Split date string (YYYY-MM-DD) into weekday abbreviation and day number.
 */
export function getCalendarCardData(dateStr, lang = 'pt', timezone) {
  if (dateStr === 'upcoming') {
    return {
      weekday: lang === 'pt' ? 'Mais Tarde' : 'Later',
      dayNumber: ''
    };
  }

  // Get today and tomorrow dates in user's timezone to check matches
  const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: timezone });
  const tomorrow = new Date();
  tomorrow.setDate(tomorrow.getDate() + 1);
  const tomorrowStr = tomorrow.toLocaleDateString('en-CA', { timeZone: timezone });

  const [year, month, day] = dateStr.split('-').map(Number);
  const localDate = new Date(year, month - 1, day);

  let weekday;
  if (dateStr === todayStr) {
    weekday = lang === 'pt' ? 'Hoje' : 'Today';
  } else if (dateStr === tomorrowStr) {
    weekday = lang === 'pt' ? 'Amanhã' : 'Tomorrow';
  } else {
    weekday = localDate.toLocaleDateString(lang === 'pt' ? 'pt-PT' : 'en-US', { weekday: 'short' });
    weekday = weekday.replace('.', '');
    weekday = weekday.charAt(0).toUpperCase() + weekday.slice(1);
  }

  const dayNumber = localDate.getDate();

  return { weekday, dayNumber };
}

export default function DateTabs({ dates, selectedDate, onSelectDate, lang = 'pt', timezone, gameCounts }) {
  return (
    <div className="mf-calendar-strip" role="tablist" aria-label={lang === 'pt' ? 'Datas dos jogos' : 'Match dates'}>
      {dates.map((date) => {
        const isActive = date === selectedDate;
        const count = gameCounts[date] || 0;
        const { weekday, dayNumber } = getCalendarCardData(date, lang, timezone);
        const isUpcoming = date === 'upcoming';

        return (
          <button
            key={date}
            type="button"
            role="tab"
            aria-selected={isActive}
            className={`mf-calendar-card ${isActive ? 'mf-calendar-card--active' : ''} ${isUpcoming ? 'mf-calendar-card--upcoming' : ''}`}
            onClick={() => onSelectDate(date)}
          >
            <span className="mf-calendar-card__weekday">{weekday}</span>
            {dayNumber && <span className="mf-calendar-card__day">{dayNumber}</span>}
            <span className="mf-calendar-card__count">{count}</span>
          </button>
        );
      })}
    </div>
  );
}
