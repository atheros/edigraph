import { useMemo, useState } from 'react';
import { centerFeature, DEFAULT_KEYCHAIN, DEFAULT_MAGNET, isFeatureTool, type CenterAxis, type Position, type PrintFeature } from './core/features.ts';
import type { Bounds, Profile, Tool, VoxelModel } from './core/model.ts';
import type { FeatureEditing } from './Viewport.tsx';

function precise(value: number) { return Math.round(value * 100) / 100; }

export function usePrintFeatures({ model, tool, profile, bounds, onEdit }: {
  model: VoxelModel; tool: Tool; profile: Profile; bounds?: Bounds; onEdit: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string>();
  const [placing, setPlacing] = useState(false);
  const [draft, setDraft] = useState<PrintFeature>();
  const features = useMemo(() => model.features().filter(feature => feature.kind === tool), [model, model.revision, tool]);
  const markers = useMemo(() => draft ? features.map(feature => feature.id === draft.id ? draft : feature) : features, [draft, features]);
  const selected = features.find(feature => feature.id === selectedId);
  const available = Boolean(bounds) && profile.baseEnabled;
  const unavailableHint = bounds ? 'Enable the base in the print profile.' : 'Draw a voxel to create a base.';

  function reset() {
    setSelectedId(undefined);
    setPlacing(false);
    setDraft(undefined);
  }
  function select(id?: string) {
    reset();
    setSelectedId(id);
  }
  function change(feature: PrintFeature) {
    setDraft(undefined);
    if (model.editFeature(feature.id, feature)) onEdit();
  }
  function center(axis: CenterAxis) {
    if (selected && bounds) change(centerFeature(selected, bounds, profile.pitch, axis));
  }
  function remove() {
    if (selected && model.editFeature(selected.id)) {
      reset();
      onEdit();
    }
  }
  function place(point: Position) {
    if (!available || !isFeatureTool(tool)) return;
    const anchor = { id: crypto.randomUUID(), ...point };
    const feature: PrintFeature = tool === 'magnet' ? { ...DEFAULT_MAGNET, ...anchor } : { ...DEFAULT_KEYCHAIN, ...anchor };
    change(feature);
    select(feature.id);
  }
  function add() {
    if (placing) { setPlacing(false); return; }
    if (!available || !bounds) return;
    if (tool === 'keychain' && !features.length) {
      // Start on the positive Y edge, centered on an actual voxel in the top row.
      const middle = (bounds.minX + bounds.maxX) / 2;
      let x = bounds.minX;
      let distance = Infinity;
      for (const cell of model.cells()) {
        const next = Math.abs(cell.x - middle);
        if (cell.y !== bounds.maxY || next >= distance) continue;
        x = cell.x;
        distance = next;
      }
      place({ x: (x + 0.5) * profile.pitch, y: (bounds.maxY + 1) * profile.pitch + profile.baseOffset });
      return;
    }
    setPlacing(true);
    setSelectedId(undefined);
    setDraft(undefined);
  }

  const editing: FeatureEditing | undefined = isFeatureTool(tool) ? {
    features: markers, selected: selected?.id, placing,
    onSelect: select,
    onPlace: point => place({ x: precise(point.x), y: precise(point.y) }),
    onDrag: (phase, feature, point) => {
      if (phase === 'cancel') { setDraft(undefined); return; }
      if (!point || feature.id !== selected?.id) return;
      const moved = { ...selected, x: precise(point.x), y: precise(point.y) };
      if (phase === 'move') setDraft(moved);
      else {
        setDraft(undefined);
        change(moved);
      }
    },
  } : undefined;

  const rotationPreview = draft?.kind === 'keychain' && draft.id === selected?.id ? draft.rotation : undefined;
  return { features, selected, placing, available, unavailableHint, editing, reset, select, change, remove, add, center,
    rotationPreview, preview: setDraft };
}
