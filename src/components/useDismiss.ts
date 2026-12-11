import { useEffect, useRef, type RefObject } from 'react';

/** Closes a popover on a pointer press outside `container` or on Escape. */
export function useDismiss(container: RefObject<HTMLElement | null>, open: boolean, close: () => void) {
  const onClose = useRef(close);
  onClose.current = close;
  useEffect(() => {
    if (!open) return;
    const pointer = (event: PointerEvent) => {
      if (!container.current?.contains(event.target as Node)) onClose.current();
    };
    const key = (event: KeyboardEvent) => { if (event.key === 'Escape') onClose.current(); };
    window.addEventListener('pointerdown', pointer);
    window.addEventListener('keydown', key);
    return () => {
      window.removeEventListener('pointerdown', pointer);
      window.removeEventListener('keydown', key);
    };
  }, [container, open]);
}
