import { useLanguage } from '../i18n/LanguageProvider.tsx';
import { IconPlus, IconTrash } from '@tabler/icons-react';
import { IconButton } from '../components/IconButton.tsx';
import { NumberField } from '../components/NumberField.tsx';
import type { CenterAxis, FeatureTool, KeychainCutThrough, KeychainLoop, MagnetPocket, PrintFeature } from '../core/features.ts';

function MagnetFields({ feature, onChange }: { feature: MagnetPocket; onChange: (feature: MagnetPocket) => void }) {
  const { t } = useLanguage();
  function changeShape(shape: MagnetPocket['shape']) {
    const { id, x, y, depth } = feature;
    if (shape === 'rectangle' && feature.shape === 'round') {
      onChange({ id, x, y, depth, kind: 'magnet', shape, width: feature.diameter, length: feature.diameter });
    } else if (shape === 'round' && feature.shape === 'rectangle') {
      onChange({ id, x, y, depth, kind: 'magnet', shape, diameter: Math.min(feature.width, feature.length) });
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
    <label className="feature-select">{t('feature.shape')} <select value={feature.shape}
      onChange={event => changeShape(event.currentTarget.value as MagnetPocket['shape'])}>
      <option value="round">{t('feature.round')}</option><option value="rectangle">{t('feature.rectangle')}</option>
    </select></label>
    {size}
    <NumberField label={t('feature.depth')} value={feature.depth} min={0.01} commitOnBlur onChange={depth => onChange({ ...feature, depth })} />
  </>;
}

function KeychainFields({ feature, rotationPreview, onPreview, onChange }: {
  feature: KeychainLoop; rotationPreview?: number; onPreview: (feature?: KeychainLoop) => void; onChange: (feature: KeychainLoop) => void;
}) {
  const { t } = useLanguage();
  const { id, x, y, diameter, frame, rotation } = feature;
  const angle = rotationPreview ?? rotation ?? 0;
  function changeShape(shape: string) {
    const anchor = { id, x, y, diameter, frame, rotation, kind: 'keychain' as const };
    if (shape === 'slot') onChange({ ...anchor, shape, length: Math.min(10000, diameter * 2) });
    else onChange({ ...anchor, shape: 'round' });
  }
  function commitRotation(value: number) {
    if (value !== (rotation ?? 0)) onChange({ ...feature, rotation: value });
    else onPreview();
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
    cutThrough = <label className="feature-select">{t('feature.cutThrough')} <select value={hole.cutThrough ?? 'none'}
      onChange={event => onChange({ ...hole, cutThrough: event.currentTarget.value as KeychainCutThrough })}>
      <option value="none">{t('common.none')}</option><option value="base">{t('common.base')}</option><option value="all">{t('common.all')}</option>
    </select></label>;
  }
  return <>
    <label className="feature-select">{t('feature.opening')} <select value={feature.shape ?? 'round'}
      onChange={event => changeShape(event.currentTarget.value)}>
      <option value="round">{t('feature.hole')}</option><option value="slot">{t('feature.slot')}</option>
    </select></label>
    {opening}
    {cutThrough}
    <NumberField label={t('feature.frameWidth')} value={frame} min={0.01} commitOnBlur
      onChange={frame => onChange({ ...feature, frame })} />
    <div className="feature-rotation">
      <NumberField label={t('feature.rotation')} value={angle} max={360} unit="°" commitOnBlur onChange={commitRotation} />
      <input aria-label={t('feature.rotationSlider')} type="range" min={0} max={360} step={0.1} value={angle}
        onChange={event => onPreview({ ...feature, rotation: event.currentTarget.valueAsNumber })}
        onPointerUp={finishSlider}
        onPointerCancel={() => onPreview()}
        onKeyUp={finishSlider} onBlur={finishSlider} />
    </div>
  </>;
}

export function FeaturePanel({ tool, features, selected, placing, available, unavailableHint, rotationPreview,
  onAdd, onSelect, onChange, onDelete, onCenter, onPreview }: {
  tool: FeatureTool; features: readonly PrintFeature[]; selected?: PrintFeature; placing: boolean; available: boolean;
  unavailableHint: 'feature.enableBase' | 'feature.drawBase'; rotationPreview?: number; onAdd: () => void; onSelect: (id?: string) => void;
  onChange: (feature: PrintFeature) => void; onDelete: () => void;
  onCenter: (axis: CenterAxis) => void; onPreview: (feature?: KeychainLoop) => void;
}) {
  const { t } = useLanguage();
  const deleteLabel = tool === 'magnet' ? t('feature.deleteMagnet') : t('feature.deleteLoop');
  const properties = tool === 'magnet' ? t('feature.magnetProperties') : t('feature.loopProperties');
  const label = tool === 'magnet' ? t('tool.magnet') : t('feature.loop');
  let addLabel = tool === 'magnet' ? t('feature.addMagnet') : t('feature.addLoop');
  if (placing) addLabel = t('feature.cancelPlacement');
  let hint = '';
  if (!available) hint = t(unavailableHint);
  else if (placing) hint = tool === 'magnet' ? t('feature.placeMagnet') : t('feature.placeLoop');
  else if (features.length) hint = t('feature.dragMove');
  let picker = null;
  if (features.length) {
    picker = <select aria-label={label} value={selected?.id ?? ''} onChange={event => onSelect(event.currentTarget.value || undefined)}>
      <option value="">{t('feature.select')}</option>
      {features.map((feature, index) => <option key={feature.id} value={feature.id}>{t('feature.numbered', { label, index: index + 1 })}</option>)}
    </select>;
  }
  let fields = null;
  if (selected?.kind === 'magnet') fields = <MagnetFields feature={selected} onChange={onChange} />;
  if (selected?.kind === 'keychain') fields = <KeychainFields feature={selected} onChange={onChange}
    rotationPreview={rotationPreview} onPreview={onPreview} />;
  let selectedActions = null;
  if (selected) {
    let both = null;
    if (selected.kind === 'magnet') both = <button type="button" onClick={() => onCenter('both')}>{t('feature.centerModel')}</button>;
    selectedActions = <>
      <IconButton label={deleteLabel} onClick={onDelete}><IconTrash size={16} /></IconButton>
      <div className="feature-centering" role="group" aria-label={t('feature.center')}>
        {both}
        <button type="button" onClick={() => onCenter('x')}>{t('feature.centerX')}</button>
        <button type="button" onClick={() => onCenter('y')}>{t('feature.centerY')}</button>
      </div>
    </>;
  }
  return <section className="feature-panel" aria-label={properties}>
    <div className="feature-actions">
      <button type="button" className="selection-place" disabled={!available && !placing} onClick={onAdd}>
        <IconPlus size={16} aria-hidden="true" />{addLabel}
      </button>
      {picker}
      {selectedActions}
      <span className="feature-hint" role="status">{hint}</span>
    </div>
    {fields && <div className="feature-fields" key={selected?.id}>{fields}</div>}
  </section>;
}
