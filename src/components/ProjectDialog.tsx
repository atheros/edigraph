import { useLayoutEffect, useRef, type ReactNode } from 'react';

export function ProjectDialog({ className, title, description, onDismiss, children }: {
  className: string; title: string; description?: string; onDismiss?: () => void; children: ReactNode;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  useLayoutEffect(() => {
    const dialog = ref.current;
    dialog?.showModal();
    dialog?.querySelector<HTMLElement>('[data-dialog-focus]')?.focus();
    return () => dialog?.close();
  }, []);

  return <dialog ref={ref} className={`popover project-dialog ${className}`} aria-labelledby={title} aria-describedby={description}
    onKeyDown={event => event.stopPropagation()} onCancel={event => {
      event.preventDefault();
      onDismiss?.();
    }}>
    {children}
  </dialog>;
}
