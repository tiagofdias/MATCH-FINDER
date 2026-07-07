/**
 * EmptyState — friendly empty / error message (Peak-End: clear, calm endings).
 */
export default function EmptyState({ icon = '📺', title, text, action }) {
  return (
    <div className={action ? 'mf-error' : 'mf-empty'}>
      <span className={action ? 'mf-error__icon' : 'mf-empty__icon'} aria-hidden="true">
        {icon}
      </span>
      <h2 className={action ? 'mf-error__title' : 'mf-empty__title'}>{title}</h2>
      {text && <p className={action ? 'mf-error__text' : 'mf-empty__text'}>{text}</p>}
      {action && (
        <button className="mf-error__btn" onClick={action.onClick}>
          {action.label}
        </button>
      )}
    </div>
  );
}
