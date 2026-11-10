import { useEffect, useRef } from 'react';
import Icon from './Icon';

/** Native modal dialog: Esc closes it and keyboard focus stays inside while it is open. */
export default function Dialog({ open, onClose, title, closeLabel, children }) {
  const ref = useRef(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (open && !el.open) el.showModal();
    if (!open && el.open) el.close();
  }, [open]);
  return (
    <dialog ref={ref} className="dialog" onClose={onClose} aria-labelledby="dialog-title"
      onClick={e => { if (e.target === ref.current) onClose(); }}>
      {open && <>
        <div className="dialog__head">
          <h2 className="dialog__title" id="dialog-title">{title}</h2>
          <button type="button" className="btn btn--small" onClick={onClose}>
            <Icon name="close" size={20} />{closeLabel}
          </button>
        </div>
        <div className="dialog__body">{children}</div>
      </>}
    </dialog>
  );
}
