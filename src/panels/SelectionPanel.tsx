import { useLanguage } from '../i18n/LanguageProvider.tsx';
import {
  IconArrowDown, IconArrowUp, IconArrowsMove, IconCheck, IconClipboard, IconCopy, IconScissors, IconX,
} from '@tabler/icons-react';
import { IconButton } from '../components/IconButton.tsx';
import { SegmentedControl } from '../components/SegmentedControl.tsx';
import { MAX_LAYER } from '../core/model.ts';
import type { SelectionDepth } from '../core/selection.ts';
import type { useVoxelSelection } from '../useVoxelSelection.ts';

const depthModes = [{ id: 'limited', label: 'selection.limited' }, { id: 'all', label: 'selection.allLayers' }] as const;

export function SelectionOptions({ depth, onChange }: { depth: SelectionDepth; onChange: (depth: SelectionDepth) => void }) {
  const { t } = useLanguage();
  let mode: 'limited' | 'all' = 'limited';
  if (depth.all) mode = 'all';
  return <div className="selection-options">
    <SegmentedControl className="selection-depth" label={t('selection.depth')} segments={depthModes.map(item => ({ ...item, label: t(item.label) }))} value={mode}
      onChange={next => onChange({ ...depth, all: next === 'all' })} />
    <label className="layer-field" title={t('selection.layersHint')}>
      {t('selection.layers')} <input type="number" min={1} max={MAX_LAYER} step={1} value={depth.layers} disabled={depth.all}
        onChange={event => {
          const value = Number(event.target.value);
          onChange({ ...depth, layers: Math.max(1, Math.min(MAX_LAYER, Math.trunc(value) || 1)) });
        }} />
    </label>
  </div>;
}

export function SelectionActions({ selection, moving, onMove }: {
  selection: ReturnType<typeof useVoxelSelection>; moving: boolean; onMove: () => void;
}) {
  const { t, plural } = useLanguage();
  const { count, pasting, canPaste, canRaise, canLower, copy, paste, place, shiftLayer, cancel } = selection;
  if (!count && !canPaste && !moving) return null;
  let hint = null;
  let selectedActions = null;
  let pasteButton = null;
  let placement = null;
  if (count) {
    const category = plural(count);
    let countKey: 'one' | 'few' | 'many' | 'other' = 'other';
    if (category === 'one' || category === 'few' || category === 'many') countKey = category;
    hint = <span className="selection-count" role="status">{t(`selection.count.${countKey}`, { count })}</span>;
    if (!pasting) selectedActions = <>
      <IconButton label={t('selection.copy')} onClick={() => copy()}><IconCopy size={17} /></IconButton>
      <IconButton label={t('selection.cut')} onClick={() => copy(true)}><IconScissors size={17} /></IconButton>
    </>;
  } else if (moving) hint = <span className="selection-count">{t('selection.selectToMove')}</span>;
  if (!pasting) pasteButton = <IconButton label={t('selection.paste')} disabled={!canPaste} onClick={paste}><IconClipboard size={17} /></IconButton>;
  if (pasting) placement = <button className="selection-place" title={t('selection.placeHint')} onClick={place}>
    <IconCheck size={17} />{t('selection.place')}
  </button>;
  let movement = null;
  if (count) {
    let moveButton = null;
    if (!pasting) moveButton = <IconButton label={t('selection.move')} active={moving} onClick={onMove}><IconArrowsMove size={17} /></IconButton>;
    movement = <>
      {moveButton}
      <IconButton label={t('selection.raise')} disabled={!canRaise} onClick={() => shiftLayer(1)}><IconArrowUp size={17} /></IconButton>
      <IconButton label={t('selection.lower')} disabled={!canLower} onClick={() => shiftLayer(-1)}><IconArrowDown size={17} /></IconButton>
      {placement}
      <IconButton label={t('selection.clear')} onClick={cancel}><IconX size={17} /></IconButton>
    </>;
  }
  let moveHint = null;
  if (count && moving) moveHint = <span className="selection-hint">{t('selection.drag')}</span>;
  return <div className="selection-actions" role="group" aria-label={t('selection.actions')}>
    {hint}{moveHint}{selectedActions}{pasteButton}{movement}
  </div>;
}
