import { useMemo, useState } from 'react';
import { centerFeature, isFeatureTool, type CenterAxis, type Position, type PrintFeature } from './core/features.ts';
import type { Bounds, Profile, Tool, VoxelModel } from './core/model.ts';
import type { FeatureEditing } from './Viewport.tsx';

function precise(value: number) { return Math.round(value * 100) / 100; }

export function usePrintFeatures({ model, tool, profile, bounds, onEdit, onPlaced }: {
  model: VoxelModel; tool: Tool; profile: Profile; bounds?: Bounds; onEdit: () => void; onPlaced: () => void;
}) {
  const [selectedId, setSelectedId] = useState<string>();
  const [draft, setDraft] = useState<PrintFeature>();
  const features = useMemo(() => model.features(), [model, model.revision]);
  const markers = useMemo(() => draft ? features.map(feature => feature.id === draft.id ? draft : feature) : features, [draft, features]);
  const selected = tool === 'cursor' ? features.find(feature => feature.id === selectedId) : undefined;
  const index = selected ? features.filter(feature => feature.kind === selected.kind).indexOf(selected) + 1 : 0;
  const available = Boolean(bounds) && profile.baseEnabled;
  const unavailableHint = bounds ? 'feature.enableBase' as const : 'feature.drawBase' as const;

  function select(id?: string) {
    setDraft(undefined);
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
      select();
      onEdit();
    }
  }
  function place(point: Position) {
    if (!available || !isFeatureTool(tool)) return;
    const anchor = { id: crypto.randomUUID(), x: precise(point.x), y: precise(point.y) };
    const defaults = tool === 'magnet' ? profile.magnetDefaults : profile.keychainDefaults;
    const feature = { ...anchor, ...defaults };
    change(feature);
    select(feature.id);
    onPlaced();
  }
  const editing: FeatureEditing = {
    features: markers, selected: selected?.id,
    onSelect: select,
    onPlace: place,
    onDrag: (phase, feature, point) => {
      if (phase === 'cancel') { setDraft(undefined); return; }
      if (!point || feature.id !== selected?.id) return;
      const moved = { ...selected, x: precise(point.x), y: precise(point.y) };
      if (phase === 'move') setDraft(moved);
      else change(moved);
    },
  };

  return { selected, index, available, unavailableHint, editing, reset: select, change, remove, center, preview: setDraft };
}
