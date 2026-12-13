import { useState } from 'react';
import { useLanguage } from '../i18n/LanguageProvider.tsx';
import { NumberField } from './NumberField.tsx';
import type { KeychainCutThrough, KeychainSettings, MagnetSettings } from '../core/features.ts';

export function MagnetFields({ feature, onChange }: { feature: MagnetSettings; onChange: (feature: MagnetSettings) => void }) {
  const { t } = useLanguage();
  function changeShape(shape: string) {
    const { depth } = feature;
    if (shape === 'rectangle' && feature.shape === 'round') {
      onChange({ kind: 'magnet', depth, shape, width: feature.diameter, length: feature.diameter });
    } else if (shape === 'round' && feature.shape === 'rectangle') {
      onChange({ kind: 'magnet', depth, shape, diameter: Math.min(feature.width, feature.length) });
    }
  }
  let size;
  if (feature.shape === 'round') {
    const round = feature;
    size = <NumberField label={t('feature.diameter')} value={round.diameter} min={0.01} commitOnBlur
      onChange={diameter => onChange({ ...round, diameter })} />;
  } else {
    const rectangle = feature;
    size = <>
      <NumberField label={t('feature.width')} value={rectangle.width} min={0.01} commitOnBlur onChange={width => onChange({ ...rectangle, width })} />
      <NumberField label={t('feature.length')} value={rectangle.length} min={0.01} commitOnBlur onChange={length => onChange({ ...rectangle, length })} />
    </>;
  }
  return <>
    <label className="number-row feature-select"><span className="field-label">{t('feature.shape')}</span>
      <select value={feature.shape} onChange={event => changeShape(event.currentTarget.value)}>
        <option value="round">{t('feature.round')}</option><option value="rectangle">{t('feature.rectangle')}</option>
      </select>
    </label>
    {size}
    <NumberField label={t('feature.depth')} value={feature.depth} min={0.01} commitOnBlur onChange={depth => onChange({ ...feature, depth })} />
  </>;
}

export function KeychainFields({ feature, onPreview, onChange }: {
  feature: KeychainSettings; onPreview?: (feature?: KeychainSettings) => void; onChange: (feature: KeychainSettings) => void;
}) {
  const { t } = useLanguage();
  const { diameter, frame, rotation } = feature;
  const [rotationPreview, setRotationPreview] = useState<number>();
  const angle = rotationPreview ?? rotation ?? 0;
  function changeShape(shape: string) {
    const settings = { kind: 'keychain' as const, diameter, frame, ...(rotation !== undefined && { rotation }) };
    if (shape === 'slot') onChange({ ...settings, shape, length: Math.min(10000, diameter * 2) });
    else onChange({ ...settings, shape: 'round' });
  }
  function cancelPreview() {
    setRotationPreview(undefined);
    onPreview?.();
  }
  function commitRotation(value: number) {
    cancelPreview();
    if (value !== (rotation ?? 0)) onChange({ ...feature, rotation: value });
  }
  function finishSlider() {
    if (rotationPreview !== undefined) commitRotation(rotationPreview);
  }
  let opening = <NumberField label={t('feature.holeDiameter')} value={diameter} min={0.01} commitOnBlur
    onChange={diameter => onChange({ ...feature, diameter })} />;
  let cutThrough = null;
  if (feature.shape === 'slot') {
    const slot = feature;
    opening = <>
      <NumberField label={t('feature.slotWidth')} min={0.01} value={diameter} commitOnBlur
        onChange={diameter => onChange({ ...slot, diameter, length: Math.max(slot.length, diameter) })} />
      <NumberField label={t('feature.slotLength')} min={diameter} value={slot.length} commitOnBlur
        onChange={length => onChange({ ...slot, length })} />
    </>;
  } else {
    const hole = feature;
    cutThrough = <label className="number-row feature-select"><span className="field-label">{t('feature.cutThrough')}</span>
      <select value={hole.cutThrough ?? 'none'} onChange={event => onChange({ ...hole, cutThrough: event.currentTarget.value as KeychainCutThrough })}>
        <option value="none">{t('common.none')}</option><option value="base">{t('common.base')}</option><option value="all">{t('common.all')}</option>
      </select>
    </label>;
  }
  return <>
    <label className="number-row feature-select"><span className="field-label">{t('feature.opening')}</span>
      <select value={feature.shape ?? 'round'} onChange={event => changeShape(event.currentTarget.value)}>
        <option value="round">{t('feature.hole')}</option><option value="slot">{t('feature.slot')}</option>
      </select>
    </label>
    {opening}
    {cutThrough}
    <NumberField label={t('feature.frameWidth')} value={frame} min={0.01} commitOnBlur
      onChange={frame => onChange({ ...feature, frame })} />
    <NumberField label={t('feature.rotation')} value={angle} max={360} unit="°" commitOnBlur onChange={commitRotation} />
    <input className="feature-rotation-slider" aria-label={t('feature.rotationSlider')} type="range" min={0} max={360} step={0.1} value={angle}
      onChange={event => {
        const rotation = event.currentTarget.valueAsNumber;
        setRotationPreview(rotation);
        onPreview?.({ ...feature, rotation });
      }}
      onPointerUp={finishSlider} onPointerCancel={cancelPreview} onKeyUp={finishSlider} onBlur={finishSlider} />
  </>;
}
