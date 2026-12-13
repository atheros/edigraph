import { useLanguage } from '../i18n/LanguageProvider.tsx';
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

export function ReferenceImageControls({ reference, editing, onToggleEdit, onLoad, onAdjust, onRemove }: {
  reference?: ReferenceImage; editing: boolean; onToggleEdit: () => void;
  onLoad: (file: File) => void; onAdjust: (settings: Partial<ReferenceImageSettings>) => void; onRemove: () => void;
}) {
  const { t } = useLanguage();
  const [open, setOpen] = useState(false);
  const container = useRef<HTMLDivElement>(null);
  const input = useRef<HTMLInputElement>(null);
  useDismiss(container, open, () => setOpen(false));

  let editButton = null;
  let settings = null;
  let remove = null;
  let loadLabel = t('reference.load');
  if (reference) {
    editButton = <IconButton label={t('reference.move')} active={editing} onClick={() => {
      setOpen(false);
      onToggleEdit();
    }}><IconArrowsMove size={16} /></IconButton>;
    settings = <>
      <div className="reference-filename" title={reference.name}>{reference.name}</div>
      <PercentageSlider label={t('reference.opacity')} min={5} max={100} value={reference.opacity} onChange={opacity => onAdjust({ opacity })} />
      <label className="reference-field">
        <span>{t('reference.placement')}</span>
        <select value={reference.placement} onChange={event => {
          const placement = event.currentTarget.value;
          if (placement === 'above' || placement === 'base') onAdjust({ placement });
        }}>
          <option value="above">{t('reference.above')}</option>
          <option value="base">{t('reference.base')}</option>
        </select>
      </label>
    </>;
    loadLabel = t('reference.replace');
    remove = <button onClick={onRemove}>{t('reference.remove')}</button>;
  }
  let menu = null;
  if (open) menu = <div className="popover reference-popover" role="group" aria-label={t('reference.controls')}>
    {settings}
    <div className="reference-actions">
      <button onClick={() => input.current?.click()}>{loadLabel}</button>
      {remove}
    </div>
    <p className="reference-drop-instruction">{t('reference.dropHint')}</p>
  </div>;

  return <div className="reference-controls" ref={container}>
    <IconButton label={t('reference.image')} active={open} onClick={() => setOpen(value => !value)}><IconPhoto size={16} /></IconButton>
    {editButton}
    {menu}
    <input ref={input} type="file" accept=".png,.jpg,.jpeg,.webp,.gif,.bmp,.avif" hidden onChange={event => {
      const file = event.currentTarget.files?.[0];
      event.currentTarget.value = '';
      if (file) onLoad(file);
    }} />
  </div>;
}
