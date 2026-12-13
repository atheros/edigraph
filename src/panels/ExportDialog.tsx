import { useLanguage } from '../i18n/LanguageProvider.tsx';
import { useId, useLayoutEffect, useRef, useState } from 'react';
import { IconFileExport } from '@tabler/icons-react';
import type { SimpleMessageKey } from '../i18n/translate.ts';
import { COLOR_DEPTH_LAYERS, type ColorDepthLayers } from '../core/color-depth.ts';
import {
  DEFAULT_THREE_MF_PROFILE, THREE_MF_PROFILES, type ExportFeatures, type ExportOptions, type ModelFormat, type ThreeMfProfile,
} from '../exporters/export.ts';
import { STL_UNITS, type StlUnit } from '../exporters/stl.ts';

const profiles: Record<ThreeMfProfile, { label: SimpleMessageKey; note: SimpleMessageKey }> = {
  basic: { label: 'export.basic3mf', note: 'export.basic3mfNote' },
  'multi-part': { label: 'export.multiPart', note: 'export.multiPartNote' },
  'multi-extruder': { label: 'export.multiExtruder', note: 'export.multiExtruderNote' },
};
const unitLabels: Record<StlUnit, SimpleMessageKey> = { mm: 'export.mm', in: 'export.inches' };

type FeatureItem = { id: string };

function FeatureGroup({ label, itemKey, items, selected, disabled, onChange }: {
  label: string; itemKey: 'feature.magnetNumber' | 'feature.loopNumber'; items: readonly FeatureItem[]; selected: readonly string[]; disabled?: boolean; onChange: (ids: string[]) => void;
}) {
  const { t } = useLanguage();
  if (!items.length) return null;
  const selection = new Set(disabled ? [] : selected);
  const all = items.every(item => selection.has(item.id));
  const some = items.some(item => selection.has(item.id));
  return <fieldset className="export-feature-group" disabled={disabled} aria-label={label}>
    <label className="export-feature-heading">
      <input type="checkbox" checked={all} ref={input => { if (input) input.indeterminate = some && !all; }}
        onChange={event => {
          if (event.currentTarget.checked) onChange(items.map(item => item.id));
          else onChange([]);
        }} />
      {label}
    </label>
    <div className="export-feature-items">
      {items.map((item, index) => <label key={item.id}>
        <input type="checkbox" checked={selection.has(item.id)} onChange={event => {
          if (event.currentTarget.checked) selection.add(item.id);
          else selection.delete(item.id);
          onChange([...selection]);
        }} />
        {t(itemKey, { index: index + 1 })}
      </label>)}
    </div>
  </fieldset>;
}

export function ExportDialog({ format, features, onExport, onClose }: {
  format: ModelFormat; features: ExportFeatures; onExport: (options: ExportOptions) => void; onClose: () => void;
}) {
  const { t } = useLanguage();
  const dialog = useRef<HTMLDialogElement>(null);
  const id = useId();
  const [profile, setProfile] = useState<ThreeMfProfile>(DEFAULT_THREE_MF_PROFILE);
  const [colorDepthLayers, setColorDepthLayers] = useState<ColorDepthLayers>();
  const [units, setUnits] = useState<StlUnit>('mm');
  const [withBase, setWithBase] = useState(true);
  const [withVoxels, setWithVoxels] = useState(true);
  const [magnetIds, setMagnetIds] = useState(() => features.magnets.map(item => item.id));
  const [loopIds, setLoopIds] = useState(() => features.loops.map(item => item.id));
  useLayoutEffect(() => { dialog.current?.showModal(); }, []);

  const base = features.model.base && withBase;
  const voxels = features.model.voxels && withVoxels;
  const showColorDepth = format === '3mf' && profile !== 'basic' && voxels;
  const showDependency = !base && Boolean(features.magnets.length || features.loops.length);
  let title = t('export.title3mf');
  let note = t(profiles[profile].note);
  let settings = <label className="export-field">{t('export.profile')}
    <select value={profile} aria-describedby={`${id}-setting`} onChange={event => setProfile(event.currentTarget.value as ThreeMfProfile)}>
      {THREE_MF_PROFILES.map(value => <option key={value} value={value}>{t(profiles[value].label)}</option>)}
    </select>
  </label>;
  if (format === 'stl') {
    title = t('export.titleStl');
    note = t('export.stlUnitsNote');
    settings = <label className="export-field">{t('export.units')}
      <select value={units} aria-describedby={`${id}-setting`} onChange={event => setUnits(event.currentTarget.value as StlUnit)}>
        {STL_UNITS.map(value => <option key={value} value={value}>{t(unitLabels[value])}</option>)}
      </select>
    </label>;
  }
  let colorDepth = null;
  if (showColorDepth) {
    colorDepth = <div>
      <label className="export-field export-color-depth">{t('export.colorDepth')}
        <select value={colorDepthLayers ?? ''} aria-describedby={`${id}-color-depth`} onChange={event => {
          const value = Number(event.currentTarget.value);
          setColorDepthLayers(COLOR_DEPTH_LAYERS.find(layers => layers === value));
        }}>
          <option value="">{t('common.off')}</option>
          {COLOR_DEPTH_LAYERS.map(layers => <option key={layers} value={layers}>{t('export.layerLimit', { count: layers })}</option>)}
        </select>
      </label>
      <p className="export-setting-note" id={`${id}-color-depth`}>
        {t('export.colorDepthNote')}
      </p>
    </div>;
  }

  function submit() {
    if (!base && !voxels) return;
    const selection = { base, voxels, magnetIds: base ? magnetIds : [], loopIds: base ? loopIds : [] };
    if (format === 'stl') onExport({ format, units, features: selection });
    else onExport({ format, profile, colorDepthLayers: showColorDepth ? colorDepthLayers : undefined, features: selection });
    dialog.current?.close();
  }

  return <dialog ref={dialog} className="popover export-dialog" aria-labelledby={id} onClose={onClose}
    onKeyDown={event => event.stopPropagation()}>
    <form className="export-form" onSubmit={event => { event.preventDefault(); submit(); }}>
      <h2 id={id}><IconFileExport size={19} aria-hidden="true" />{title}</h2>
      <div>
        {settings}
        <p className="export-setting-note" id={`${id}-setting`}>{note}</p>
      </div>
      {colorDepth}
      <div>
        <h3 id={`${id}-features`}>{t('export.features')}</h3>
        <div className="export-features" role="group" aria-labelledby={`${id}-features`}>
          <fieldset className="export-feature-group">
            <legend>{t('export.model')}</legend>
            <div className="export-feature-items">
              {features.model.base && <label><input type="checkbox" checked={base}
                onChange={event => setWithBase(event.currentTarget.checked)} />{t('common.base')}</label>}
              <label><input type="checkbox" checked={voxels} disabled={!features.model.voxels}
                onChange={event => setWithVoxels(event.currentTarget.checked)} />{t('export.voxels')}</label>
            </div>
          </fieldset>
          <FeatureGroup label={t('export.magnets')} itemKey="feature.magnetNumber" items={features.magnets} selected={magnetIds} disabled={!base} onChange={setMagnetIds} />
          <FeatureGroup label={t('export.loops')} itemKey="feature.loopNumber" items={features.loops} selected={loopIds} disabled={!base} onChange={setLoopIds} />
        </div>
        {showDependency && <p className="export-setting-note" role="status">{t('export.requiresBase')}</p>}
      </div>
      <div className="export-dialog-actions">
        <button type="button" onClick={() => dialog.current?.close()}>{t('common.cancel')}</button>
        <button type="submit" disabled={!base && !voxels}>{t('common.export')}</button>
      </div>
    </form>
  </dialog>;
}
