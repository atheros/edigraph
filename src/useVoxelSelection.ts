import { useMemo, useRef, useState } from 'react';
import { height, MAX_LAYER, recolorColumn, type Color, type Point, type Tool, type VoxelModel, type VoxelSpan } from './core/model.ts';
import {
  isSelectionTool, offsetSelection, selectVoxels, type SelectionDepth, type SelectionOverlay, type SelectionShape,
} from './core/selection.ts';
import type { SelectionStrokeHandler } from './Viewport.tsx';

const origin: Point = { x: 0, y: 0, z: 0 };
const empty: readonly VoxelSpan[] = [];
type Gesture = { shape: SelectionShape; depth: SelectionDepth } | { start: Point };

export function useVoxelSelection({ model, tool, onMove, onEdit, onPaste, onError }: {
  model: VoxelModel;
  tool: Tool;
  onMove: () => void;
  onEdit: (chunks: Set<string>, placed?: readonly VoxelSpan[]) => void;
  onPaste: (spans: readonly VoxelSpan[]) => void;
  onError: (message: string) => void;
}) {
  const [depth, setDepth] = useState<SelectionDepth>({ all: false, layers: 1 });
  const [selected, setSelected] = useState(empty);
  const [clipboard, setClipboard] = useState(empty);
  const [pasting, setPasting] = useState(false);
  const [pasteOffset, setPasteOffset] = useState(origin);
  const [dragOffset, setDragOffset] = useState<Point>();
  const [shape, setShape] = useState<SelectionShape>();
  const gesture = useRef<Gesture>(undefined);
  const spans = pasting ? clipboard : selected;
  const offset = dragOffset ?? (pasting ? pasteOffset : origin);
  const { count, bottom, top } = useMemo(() => {
    let count = 0, bottom = Infinity, top = 0;
    for (const span of spans) {
      const size = height(span.runs);
      count += size;
      bottom = Math.min(bottom, span.z);
      top = Math.max(top, span.z + size);
    }
    return { count, bottom, top };
  }, [spans]);
  const overlay: SelectionOverlay = { spans, offset, floating: pasting || Boolean(dragOffset), shape };

  function cancelGesture() {
    gesture.current = undefined;
    setShape(undefined);
    setDragOffset(undefined);
  }
  function clear() {
    cancelGesture();
    setPasting(false);
    setSelected(empty);
  }
  function cancel() {
    cancelGesture();
    if (pasting) setPasting(false);
    else setSelected(empty);
  }
  function copy(cut = false) {
    if (!selected.length || pasting || gesture.current) return;
    if (cut) {
      const changed = model.editSelection(selected, { remove: true });
      if (!changed) return;
      onEdit(changed);
      setSelected(empty);
    }
    setClipboard(selected);
  }
  function paste() {
    if (!clipboard.length || gesture.current) return;
    setPasteOffset(origin);
    setPasting(true);
    onMove();
  }
  function translate(offset: Point, paste: boolean) {
    const changed = model.editSelection(spans, { remove: !paste, offset });
    if (!changed) {
      onError('The selection does not fit at this position.');
      return;
    }
    const placed = offsetSelection(spans, offset);
    if (paste) onPaste(placed);
    onEdit(changed, placed);
    setSelected(placed);
    setPasting(false);
  }
  function place() {
    if (pasting && !gesture.current) translate(pasteOffset, true);
  }
  function recolor(from: Color, to: Color) {
    setSelected(previous => previous.map(span => ({ ...span, runs: recolorColumn(span.runs, from, to) })));
  }
  function shiftLayer(z: number) {
    if (!count || gesture.current || bottom + offset.z + z < 0 || top + offset.z + z > MAX_LAYER) return;
    const next = { ...offset, z: offset.z + z };
    if (pasting) setPasteOffset(next);
    else translate(next, false);
  }

  const onStroke: SelectionStrokeHandler = (phase, point) => {
    if (phase === 'cancel') { cancelGesture(); return; }
    if (phase === 'start') {
      if (!point) return;
      if (isSelectionTool(tool)) {
        setPasting(false);
        const draft = { tool, points: [point], z: point.z };
        gesture.current = { shape: draft, depth };
        setShape(draft);
      } else if (tool === 'move' && count) gesture.current = { start: point };
      return;
    }
    const active = gesture.current;
    if (!active) return;
    if ('shape' in active) {
      if (point) {
        const { tool, points } = active.shape;
        const last = points.at(-1)!;
        if (last.x !== point.x || last.y !== point.y) {
          active.shape = { ...active.shape, points: tool === 'box-select' ? [points[0], point] : [...points, point] };
        }
      }
      if (phase === 'finish') {
        cancelGesture();
        setSelected(selectVoxels(model, active.shape, active.depth));
      } else setShape(active.shape);
    } else {
      const base = pasting ? pasteOffset : origin;
      const next = point ? { x: base.x + point.x - active.start.x, y: base.y + point.y - active.start.y, z: base.z } : base;
      if (phase === 'finish') {
        cancelGesture();
        if (next.x === base.x && next.y === base.y) return;
        if (pasting) setPasteOffset(next);
        else translate(next, false);
      } else if (next.x !== base.x || next.y !== base.y) setDragOffset(next);
      else setDragOffset(undefined);
    }
  };

  return {
    depth, setDepth, overlay, count, pasting, canPaste: clipboard.length > 0,
    canRaise: count > 0 && top + offset.z < MAX_LAYER, canLower: count > 0 && bottom + offset.z > 0,
    onStroke, clear, cancel, copy, paste, place, recolor, shiftLayer,
    leaveMove: () => { if (pasting) cancel(); },
  };
}
