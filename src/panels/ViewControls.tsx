import { IconBoxAlignTop, IconCube3dSphere, IconSquare, IconStack2, IconView360 } from '@tabler/icons-react';
import { SegmentedControl, type Segment } from '../components/SegmentedControl.tsx';
import { MAX_LAYER } from '../core/model.ts';
import type { CameraMode } from '../Viewport.tsx';

type Plane = 'surface' | 'layer';
const planes: Segment<Plane>[] = [
  { id: 'surface', label: 'Surface', Icon: IconBoxAlignTop },
  { id: 'layer', label: 'Layer', Icon: IconStack2 },
];
const cameras: Segment<CameraMode>[] = [
  { id: 'flat', label: 'Flat', Icon: IconSquare },
  { id: 'isometric', label: 'Isometric', short: 'Iso', Icon: IconCube3dSphere },
  { id: '3d', label: '3D', Icon: IconView360 },
];

function LayerField({ layer, onChange }: { layer: number; onChange: (layer: number) => void }) {
  return <label className="layer-field" title="Active layer">Z<input type="number" min="1" max={MAX_LAYER}
    aria-label="Active layer" value={layer}
    onChange={event => onChange(Math.max(1, Math.min(MAX_LAYER, Math.trunc(Number(event.target.value)) || 1)))} /></label>;
}

/** Editing plane, active layer and camera. The top bar or the workspace places it, depending on the theme. */
export function ViewControls({ activeLayer, modelHeight, onActiveLayer, mode, onMode }: {
  activeLayer: number | null; modelHeight: number; onActiveLayer: (layer: number | null) => void;
  mode: CameraMode; onMode: (mode: CameraMode) => void;
}) {
  let plane: Plane = 'surface';
  let layerField = null;
  if (activeLayer !== null) {
    plane = 'layer';
    layerField = <LayerField layer={activeLayer} onChange={onActiveLayer} />;
  }
  function choosePlane(next: Plane) {
    if (next === 'surface') onActiveLayer(null);
    else onActiveLayer(Math.max(1, modelHeight));
  }
  return <div className="view-controls">
    <SegmentedControl className="plane-modes" label="Editing plane" caption="Plane" segments={planes} value={plane} onChange={choosePlane} />
    {layerField}
    <SegmentedControl className="camera-modes" label="Workspace camera" caption="View" segments={cameras} value={mode} onChange={onMode} />
  </div>;
}
