import { useId, type ComponentPropsWithoutRef, type ReactNode } from 'react';

/**
 * A titled section. Darkroom shows a plain heading, Workshop a numbered ruled header,
 * and Arcade a striped window title bar; the dot and stripes are only drawn by Arcade.
 */
export function Panel({ title, className = '', actions, children, ...sectionProps }: ComponentPropsWithoutRef<'section'> & {
  title: string; actions?: ReactNode; children: ReactNode;
}) {
  const id = useId();
  return <section {...sectionProps} className={`panel ${className}`} aria-labelledby={id}>
    <header className="panel-header">
      <span className="panel-dot" aria-hidden="true" />
      <span className="panel-stripes" aria-hidden="true" />
      <h2 id={id}>{title}</h2>
      <span className="panel-stripes" aria-hidden="true" />
      {actions}
    </header>
    {children}
  </section>;
}
