import type { ComponentType } from 'react';

/** `short` is shown instead of `label` by themes with compact segment text. */
export type Segment<T extends string> = { id: T; label: string; short?: string; Icon?: ComponentType<{ size?: number }> };

function SegmentText({ label, short }: { label: string; short?: string }) {
  if (!short) return <span className="segment-text">{label}</span>;
  return <><span className="segment-text segment-long">{label}</span><span className="segment-text segment-short" aria-hidden="true">{short}</span></>;
}

export function SegmentedControl<T extends string>({ label, caption, segments, value, onChange, className = '' }: {
  label: string; caption?: string; segments: readonly Segment<T>[]; value: T; onChange: (value: T) => void; className?: string;
}) {
  let captionText = null;
  if (caption) captionText = <span className="segments-caption" aria-hidden="true">{caption}</span>;
  return <div className={`segments ${className}`} role="group" aria-label={label}>
    {captionText}
    {segments.map(({ id, label: text, short, Icon }) => {
      let icon = null;
      if (Icon) icon = <Icon size={16} />;
      return <button key={id} aria-pressed={id === value} onClick={() => onChange(id)}>{icon}<SegmentText label={text} short={short} /></button>;
    })}
  </div>;
}
