import { useRef, useState } from 'react';
import { IconArrowsMove, IconPhoto } from '@tabler/icons-react';
import { IconButton } from '../components/IconButton.tsx';
import { useDismiss } from '../components/useDismiss.ts';
import type { ReferenceImage, ReferenceImageSettings } from '../referenceImage.ts';

function PercentageSlider({ label, value, min, max, onChange }: {
  label: string; value: number; min: number; max: number; onChange: (value: number) => void;
}) {
  return <label className="reference-field">
    <span>{label}</span>
    <input type="range" min={min} max={max} value={value} aria-valuetext={`${value}%`}
      onChange={event => onChange(event.currentTarget.valueAsNumber)} />
    <span aria-hidden="true">{value}%</span>
  </label>;
}

export function ReferenceImageControls({ reference, moving, onToggleMove, onLoad, onAdjust, onRemove }: {
  reference?: ReferenceImage; moving: boolean; onToggleMove: () => void;
  onLoad: (file: File) => void; onAdjust: (settings: Partial<ReferenceImageSettings>) => void; onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useDismiss(container, open, () => setOpen(false));

  let moveButton = null;
  let settings = null;
  let remove = null;
  let loadLabel = 'Load image…';
  if (reference) {
    moveButton = <IconButton label="Move reference image" active={moving} onClick={() => {
      setOpen(false);
      onToggleMove();
    }}><IconArrowsMove size={16} /></IconButton>;
    settings = <>
      <div className="reference-filename" title={reference.name}>{reference.name}</div>
      <PercentageSlider label="Scale" min={5} max={400} value={reference.scale} onChange={scale => onAdjust({ scale })} />
      <PercentageSlider label="Opacity" min={5} max={100} value={reference.opacity} onChange={opacity => onAdjust({ opacity })} />
      <label className="reference-field">
        <span>Placement</span>
        <select value={reference.placement} onChange={event => {
          const placement = event.currentTarget.value;
          if (placement === 'above' || placement === 'base') onAdjust({ placement });
        }}>
          <option value="above">Above voxels</option>
          <option value="base">Workspace base</option>
        </select>
      </label>
    </>;
    loadLabel = 'Replace image…';
    remove = <button onClick={onRemove}>Remove image</button>;
  }
  let menu = null;
  if (open) menu = <div className="popover reference-popover" role="group" aria-label="Reference image controls">
    {settings}
    <div className="reference-actions">
      <button onClick={() => input.current?.click()}>{loadLabel}</button>
      {remove}
    </div>
    <p className="reference-drop-instruction">Or drop an image anywhere in the workspace.</p>
  </div>;

  return <div className="reference-controls" ref={container}>
    <IconButton label="Reference image" active={open} onClick={() => setOpen(value => !value)}><IconPhoto size={16} /></IconButton>
    {moveButton}
    {menu}
    <input ref={input} type="file" accept=".png,.jpg,.jpeg,.webp,.gif,.bmp,.avif" hidden onChange={event => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = '';
      if (file) onLoad(file);
    }} />
  </div>;
}
