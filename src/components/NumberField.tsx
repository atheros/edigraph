import { useEffect, useRef, useState } from 'react';

const MAX = 10000;

/** Shows two decimals, like the spec sheets, unless the value needs more. */
const format = (value: number) => Number.isInteger(Math.round(value * 1e6) / 1e4) ? value.toFixed(2) : String(value);
/** Accepts a decimal point or comma, whatever the system locale. */
const parse = (text: string) => text.trim() ? Number(text.trim().replace(',', '.')) : Number.NaN;

export function NumberField({ label, value, min = 0, max = MAX, unit = 'mm', commitOnBlur = false, onChange }: {
  label: string; value: number; min?: number; max?: number; unit?: string; commitOnBlur?: boolean; onChange: (value: number) => void;
}) {
  const [draft, setDraft] = useState(format(value));
  const editing = useRef(false);
  // Follow outside changes (undo, loading a project), but never reformat what the user is typing.
  useEffect(() => { if (!editing.current) setDraft(format(value)); }, [value]);
  const valid = (next: number) => Number.isFinite(next) && next >= min && next <= max;
  function commit() {
    editing.current = false;
    const next = parse(draft);
    if (valid(next)) {
      onChange(next);
      setDraft(format(next));
    } else setDraft(format(value));
  }
  return <label className="number-row"><span className="field-label">{label}</span><span className="measurement">
    <input type="text" inputMode="decimal" spellCheck={false} value={draft}
      onFocus={() => { editing.current = true; }}
      onChange={event => {
        setDraft(event.target.value);
        const next = parse(event.target.value);
        if (!commitOnBlur && valid(next)) onChange(next);
      }} onBlur={commit} onKeyDown={event => { if (event.key === 'Enter') event.currentTarget.blur(); }} />
    <span className="unit">{unit}</span></span></label>;
}
