import type { ReactNode } from 'react';

export function IconButton({ label, children, onClick, active, disabled }: {
  label: string; children: ReactNode; onClick: () => void; active?: boolean; disabled?: boolean;
}) {
  return <button className="icon-button" title={label} aria-label={label} aria-pressed={active} disabled={disabled}
    onClick={onClick}>{children}</button>;
}
