import { useEffect, useId, useRef } from 'react';
import Icon from './Icon';

/**
 * Native modal dialog: centred on a computer, a sheet from the bottom edge on a phone.
 * Esc and the phone's Back button close it, and keyboard focus stays inside while it is open.
 */
export default function Dialog({ open, onClose, title, eyebrow, closeLabel, className = '', children }) {
  const ref = useRef(null);
  const titleId = useId();
  const close = useRef(onClose);
  close.current = onClose;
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
  useEffect(() => {
    if (!open) return undefined;
    const win = window;
    let pushed = false;
    let popped = false;
    // Deferred so React's development double-mount does not leave a stray history entry.
    const timer = setTimeout(() => { win.history.pushState({ dialog: true }, ''); pushed = true; }, 0);
    const onPop = () => { popped = true; close.current(); };
    win.addEventListener('popstate', onPop);
    return () => {
      clearTimeout(timer);
      win.removeEventListener('popstate', onPop);
      if (pushed && !popped) win.history.back();
    };
  }, [open]);
  return (
    <dialog ref={ref} className={`dialog ${className}`} onClose={onClose} aria-labelledby={titleId}
      onClick={e => { if (e.target === ref.current) onClose(); }}>
      {open && <>
        <div className="dialog__head">
          <div className="dialog__heading">
            {eyebrow && <p>{eyebrow}</p>}
            <h2 className="dialog__title" id={titleId}>{title}</h2>
          </div>
          <button type="button" className="icon-btn" onClick={onClose} aria-label={closeLabel}><Icon name="close" size={20} /></button>
        </div>
        <div className="dialog__body">{children}</div>
      </>}
    </dialog>
  );
}
