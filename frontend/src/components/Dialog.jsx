import { useEffect, useId, useRef } from 'react';
import Icon from './Icon';

/** Native modal dialog: Esc closes it and keyboard focus stays inside while it is open. */
export default function Dialog({ open, onClose, title, closeLabel, children }) {
  const ref = useRef(null);
  const titleId = useId();
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  useEffect(() => {
    if (!open) return undefined;
    const previous = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { document.body.style.overflow = previous; };
  }, [open]);
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} aria-labelledby={titleId}
      onClick={e => { if (e.target === ref.current) onClose(); }}>
      {open && <>
        <div className="dialog__head">
          <h2 className="dialog__title" id={titleId}>{title}</h2>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={closeLabel}><Icon name="close" size={18} /></button>
        </div>
        <div className="dialog__body">{children}</div>
      </>}
    </dialog>
  );
}
