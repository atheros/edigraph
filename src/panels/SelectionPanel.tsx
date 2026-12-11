import {
  IconArrowDown, IconArrowUp, IconArrowsMove, IconCheck, IconClipboard, IconCopy, IconScissors, IconX,
} from '@tabler/icons-react';
import { IconButton } from '../components/IconButton.tsx';
import { SegmentedControl } from '../components/SegmentedControl.tsx';
import { MAX_LAYER } from '../core/model.ts';
import type { SelectionDepth } from '../core/selection.ts';
import type { useVoxelSelection } from '../useVoxelSelection.ts';

const depthModes = [{ id: 'limited', label: 'Limited' }, { id: 'all', label: 'All layers' }] as const;

export function SelectionOptions({ depth, onChange }: { depth: SelectionDepth; onChange: (depth: SelectionDepth) => void }) {
  let mode: 'limited' | 'all' = 'limited';
  if (depth.all) mode = 'all';
  return <div className="selection-options">
    <SegmentedControl className="selection-depth" label="Selection depth" segments={depthModes} value={mode}
      onChange={next => onChange({ ...depth, all: next === 'all' })} />
    <label className="layer-field" title="Number of layers downward from the drag’s starting layer">
      Layers <input type="number" min={1} max={MAX_LAYER} step={1} value={depth.layers} disabled={depth.all}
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
  const { count, pasting, canPaste, canRaise, canLower, copy, paste, place, shiftLayer, cancel } = selection;
  if (!count && !canPaste && !moving) return null;
  let hint = null;
  let selectedActions = null;
  let pasteButton = null;
  let placement = null;
  if (count) {
    hint = <span className="selection-count" role="status">{count.toLocaleString()} {count === 1 ? 'voxel' : 'voxels'}</span>;
    if (!pasting) selectedActions = <>
      <IconButton label="Copy (Ctrl+C)" onClick={() => copy()}><IconCopy size={17} /></IconButton>
      <IconButton label="Cut (Ctrl+X)" onClick={() => copy(true)}><IconScissors size={17} /></IconButton>
    </>;
  } else if (moving) hint = <span className="selection-count">Select voxels to move</span>;
  if (!pasting) pasteButton = <IconButton label="Paste (Ctrl+V)" disabled={!canPaste} onClick={paste}><IconClipboard size={17} /></IconButton>;
  if (pasting) placement = <button className="selection-place" title="Place pasted voxels (Enter)" onClick={place}>
    <IconCheck size={17} />Place
  </button>;
  let movement = null;
  if (count) {
    let moveButton = null;
    if (!pasting) moveButton = <IconButton label="Move selection (M)" active={moving} onClick={onMove}><IconArrowsMove size={17} /></IconButton>;
    movement = <>
      {moveButton}
      <IconButton label="Raise one layer (Page Up)" disabled={!canRaise} onClick={() => shiftLayer(1)}><IconArrowUp size={17} /></IconButton>
      <IconButton label="Lower one layer (Page Down)" disabled={!canLower} onClick={() => shiftLayer(-1)}><IconArrowDown size={17} /></IconButton>
      {placement}
      <IconButton label="Clear selection or cancel paste (Esc)" onClick={cancel}><IconX size={17} /></IconButton>
    </>;
  }
  let moveHint = null;
  if (count && moving) moveHint = <span className="selection-hint">Drag to move</span>;
  return <div className="selection-actions" role="group" aria-label="Selection actions">
    {hint}{moveHint}{selectedActions}{pasteButton}{movement}
  </div>;
}
