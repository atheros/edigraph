import { useEffect, useRef, useState } from 'react';
import { IconFileExport } from '@tabler/icons-react';
import { useDismiss } from '../components/useDismiss.ts';
import type { ModelFormat } from '../exporters/types.ts';

const formats: { id: ModelFormat; name: string; note: string }[] = [
  { id: '3mf', name: 'Color 3MF', note: 'Geometry and face colors' },
  { id: '3mf-parts', name: 'PrusaSlicer 3MF', note: 'Named parts for filament assignment' },
  { id: '3mf-orca', name: 'OrcaSlicer 3MF', note: 'Parts with assigned filament colors' },
  { id: 'stl', name: 'Binary STL', note: 'Geometry in millimeters' },
];

export function ExportMenu({ disabled, exporting, onExport }: {
  disabled: boolean; exporting: boolean; onExport: (format: ModelFormat) => void;
}) {
  const [open, setOpen] = useState(false);
  const control = useRef<HTMLDivElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  useDismiss(control, open, () => setOpen(false));
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'e' && !disabled && !exporting) {
        event.preventDefault();
        setOpen(value => !value);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [disabled, exporting]);
  useEffect(() => { if (open) first.current?.focus(); }, [open]);

  let label = 'Export';
  if (exporting) label = 'Exporting…';
  let menu = null;
  if (open) {
    menu = <div className="popover export-menu" role="menu">{formats.map((format, index) => {
      let ref = undefined;
      if (index === 0) ref = first;
      return <button key={format.id} ref={ref} role="menuitem" onClick={() => { setOpen(false); onExport(format.id); }}>
        <strong>{format.name}</strong><span>{format.note}</span></button>;
    })}</div>;
  }
  return <div className="menu-control export-control" ref={control}>
    <button className="export-button" onClick={() => setOpen(value => !value)} disabled={disabled || exporting}
      aria-expanded={open} aria-haspopup="menu" title="Export (Ctrl+E)">
      <IconFileExport size={17} /><span className="export-label">{label}</span><kbd>Ctrl E</kbd></button>
    {menu}
  </div>;
}
