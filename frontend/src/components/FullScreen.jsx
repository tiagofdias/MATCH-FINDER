import { useEffect, useRef } from 'react';

/**
 * A full-screen page on top of the current one (article reader, newspaper cover).
 * The phone's or browser's Back button closes it, as people expect, and Esc does too.
 */
export default function FullScreen({ onClose, className, label, children }) {
  const ref = useRef(null);
  const closing = useRef(false);
  useEffect(() => {
    const previousFocus = document.activeElement;
    // Deferred so React's development double-mount does not leave a stray history entry.
    let pushed = false;
    const timer = setTimeout(() => { history.pushState({ fullscreen: true }, ''); pushed = true; }, 0);
    const onPop = () => { closing.current = true; onClose(); };
    const onKey = e => { if (e.key === 'Escape') closeFullScreen(); };
    window.addEventListener('popstate', onPop);
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    ref.current?.focus();
    return () => {
      clearTimeout(timer);
      window.removeEventListener('popstate', onPop);
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
      if (pushed && !closing.current) history.back();
      previousFocus?.focus?.();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps
  return <div ref={ref} className={className} role="dialog" aria-modal="true" aria-label={label} tabIndex={-1}>{children}</div>;
}

/** Close a FullScreen from a button: going back keeps the browser history tidy. */
export const closeFullScreen = () => {
  if (history.state?.fullscreen) history.back();
  else window.dispatchEvent(new PopStateEvent('popstate'));
};
