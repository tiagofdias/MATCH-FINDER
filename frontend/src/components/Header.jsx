/**
 * Header — Centered brand on mobile, spaced on desktop.
 */
export default function Header() {
  const now = new Date();
  const dateStr = now.toLocaleDateString('pt-PT', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
  const formatted = dateStr.charAt(0).toUpperCase() + dateStr.slice(1);

  return (
    <header className="header" id="header">
      <div className="header__brand">
        <span className="header__icon">⚽</span>
        <div>
          <div className="header__logo">ONDEBOLA</div>
          <div className="header__subtitle">Onde dá a bola hoje?</div>
        </div>
      </div>
      <div className="header__right">
        <span className="header__date">{formatted}</span>
      </div>
    </header>
  );
}
