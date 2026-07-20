import React, { useState, useMemo } from 'react';

/**
 * Custom Calendar Modal for selecting match days.
 * Days with 0 matches are disabled.
 */
export default function CalendarModal({ isOpen, onClose, selectedDate, onSelectDate, lang = 'pt', timezone, gameCounts = {}, disableEmptyDays = true }) {
  if (!isOpen) return null;

  // Selected date parsed
  const initialDate = useMemo(() => {
    if (selectedDate && selectedDate !== 'upcoming') {
      const [y, m, d] = selectedDate.split('-').map(Number);
      return new Date(y, m - 1, d);
    }
    return new Date();
  }, [selectedDate]);

  const [currentMonth, setCurrentMonth] = useState(initialDate.getMonth());
  const [currentYear, setCurrentYear] = useState(initialDate.getFullYear());

  // Generate calendar days
  const daysInMonth = new Date(currentYear, currentMonth + 1, 0).getDate();
  const firstDayIndex = new Date(currentYear, currentMonth, 1).getDay(); // 0 is Sunday, 1 is Monday

  // Month names
  const monthNamesPT = [
    'Janeiro', 'Fevereiro', 'Março', 'Abril', 'Maio', 'Junho',
    'Julho', 'Agosto', 'Setembro', 'Outubro', 'Novembro', 'Dezembro'
  ];
  const monthNamesEN = [
    'January', 'February', 'March', 'April', 'May', 'June',
    'July', 'August', 'September', 'October', 'November', 'December'
  ];
  const monthName = lang === 'pt' ? monthNamesPT[currentMonth] : monthNamesEN[currentMonth];

  const weekdaysPT = ['Dom', 'Seg', 'Ter', 'Qua', 'Qui', 'Sex', 'Sáb'];
  const weekdaysEN = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];
  const weekdays = lang === 'pt' ? weekdaysPT : weekdaysEN;

  const handlePrevMonth = () => {
    if (currentMonth === 0) {
      setCurrentMonth(11);
      setCurrentYear(currentYear - 1);
    } else {
      setCurrentMonth(currentMonth - 1);
    }
  };

  const handleNextMonth = () => {
    if (currentMonth === 11) {
      setCurrentMonth(0);
      setCurrentYear(currentYear + 1);
    } else {
      setCurrentMonth(currentMonth + 1);
    }
  };

  const handleSelectDay = (day) => {
    const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    onSelectDate(dateStr);
    onClose();
  };

  const handleSelectToday = () => {
    const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: timezone });
    onSelectDate(todayStr);
    onClose();
  };

  // Generate cells
  const cells = [];
  // Empty spaces for start offset
  for (let i = 0; i < firstDayIndex; i++) {
    cells.push({ day: null, dateStr: null, count: 0 });
  }

  // Days in month
  for (let day = 1; day <= daysInMonth; day++) {
    const dateStr = `${currentYear}-${String(currentMonth + 1).padStart(2, '0')}-${String(day).padStart(2, '0')}`;
    const count = gameCounts[dateStr] || 0;
    cells.push({ day, dateStr, count });
  }

  return (
    <div className="mf-calendar-overlay" onClick={onClose} role="dialog" aria-modal="true">
      <div className="mf-calendar-modal" onClick={(e) => e.stopPropagation()}>
        <div className="mf-calendar-header">
          <button type="button" className="mf-calendar-nav-btn" onClick={handlePrevMonth}>&lt;</button>
          <span className="mf-calendar-month-title">{monthName} {currentYear}</span>
          <button type="button" className="mf-calendar-nav-btn" onClick={handleNextMonth}>&gt;</button>
        </div>

        <div className="mf-calendar-weekdays">
          {weekdays.map((wd) => (
            <div key={wd} className="mf-calendar-weekday">{wd}</div>
          ))}
        </div>

        <div className="mf-calendar-grid">
          {cells.map((cell, idx) => {
            if (!cell.day) {
              return <div key={`empty-${idx}`} className="mf-calendar-cell mf-calendar-cell--empty"></div>;
            }

             const isSelected = cell.dateStr === selectedDate;
             const todayStr = new Date().toLocaleDateString('en-CA', { timeZone: timezone });
             const isToday = cell.dateStr === todayStr;

             let hasGames = false;
             let isDisabled = false;

             if (disableEmptyDays) {
               hasGames = cell.count > 0;
               isDisabled = !hasGames;
             } else {
               try {
                 const cellTime = new Date(cell.dateStr).getTime();
                 const todayTime = new Date(todayStr).getTime();
                 const diffTime = todayTime - cellTime;
                 const isTooOld = diffTime > 30 * 24 * 60 * 60 * 1000;
                 const isFuture = cell.dateStr > todayStr;
                 isDisabled = isFuture || isTooOld;
                 hasGames = !isDisabled;
               } catch {
                 isDisabled = true;
                 hasGames = false;
               }
             }

             return (
               <button
                 key={cell.dateStr}
                 type="button"
                 disabled={isDisabled}
                 className={`mf-calendar-cell ${isSelected ? 'mf-calendar-cell--selected' : ''} ${isToday ? 'mf-calendar-cell--today' : ''} ${hasGames ? 'mf-calendar-cell--has-games' : 'mf-calendar-cell--disabled'}`}
                 onClick={() => handleSelectDay(cell.day)}
               >
                 <span className="mf-calendar-cell-day-num">{cell.day}</span>
                 {disableEmptyDays && hasGames && cell.count > 0 && (
                   <span className="mf-calendar-cell-badge">{cell.count}</span>
                 )}
               </button>
             );
           })}
        </div>

        <div className="mf-calendar-footer">
          <button type="button" className="mf-calendar-today-btn" onClick={handleSelectToday}>
            {lang === 'pt' ? 'Voltar para Hoje' : 'Back to Today'}
          </button>
          <button type="button" className="mf-calendar-close-btn" onClick={onClose}>
            {lang === 'pt' ? 'Fechar' : 'Close'}
          </button>
        </div>
      </div>
    </div>
  );
}
