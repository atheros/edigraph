import { useEffect, useRef, useState } from 'react';
import { IconFileExport } from '@tabler/icons-react';
import { useDismiss } from '../components/useDismiss.ts';
import type { ExportFeatures, ExportOptions, ModelFormat } from '../exporters/export.ts';
import { ExportDialog } from './ExportDialog.tsx';

const formats: { id: ModelFormat; name: string; note: string }[] = [
  { id: '3mf', name: '3MF', note: 'Basic, multi-part, or multi-extruder' },
  { id: 'stl', name: 'Binary STL', note: 'Millimeters or inches' },
];

export function ExportMenu({ features, exporting, onExport }: {
  features: ExportFeatures; exporting: boolean; onExport: (options: ExportOptions) => void;
}) {
  const disabled = !features.model.voxels;
  const [open, setOpen] = useState(false);
  const [dialogFormat, setDialogFormat] = useState<ModelFormat>();
  const control = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const first = useRef<HTMLButtonElement>(null);
  useDismiss(control, open, () => setOpen(false));
  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'e' && !disabled && !exporting && !dialogFormat) {
        event.preventDefault();
        setOpen(value => !value);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [disabled, exporting, dialogFormat]);
  useEffect(() => { if (open) first.current?.focus(); }, [open]);

  let label = 'Export';
  if (exporting) label = 'Exporting…';
  let menu = null;
  if (open) {
    menu = <div className="popover export-menu" role="menu">{formats.map((format, index) => {
      let ref = undefined;
      if (index === 0) ref = first;
      return <button key={format.id} ref={ref} role="menuitem" aria-haspopup="dialog"
        onClick={() => { setOpen(false); setDialogFormat(format.id); }}>
        <strong>{format.name}</strong><span>{format.note}</span></button>;
    })}</div>;
  }
  return <div className="menu-control export-control" ref={control}>
    <button ref={trigger} className="export-button" onClick={() => setOpen(value => !value)} disabled={disabled || exporting}
      aria-expanded={open} aria-haspopup="menu" title="Export (Ctrl+E)">
      <IconFileExport size={17} /><span className="export-label">{label}</span><kbd>Ctrl E</kbd></button>
    {menu}
    {dialogFormat && <ExportDialog format={dialogFormat} features={features} onExport={onExport}
      onClose={() => { setDialogFormat(undefined); trigger.current?.focus(); }} />}
  </div>;
}
