import { useLanguage } from '../i18n/LanguageProvider.tsx';
import { IconBoxAlignTop, IconCube3dSphere, IconSquare, IconStack2, IconView360 } from '@tabler/icons-react';
import { SegmentedControl, type Segment } from '../components/SegmentedControl.tsx';
import type { SimpleMessageKey, Translate } from '../i18n/translate.ts';
import { MAX_LAYER } from '../core/model.ts';
import type { CameraMode } from '../Viewport.tsx';

type Plane = 'surface' | 'layer';
type ViewSegment<T extends string> = Omit<Segment<T>, 'label' | 'short'> & { label: SimpleMessageKey; short?: SimpleMessageKey };
const planes: ViewSegment<Plane>[] = [
  { id: 'surface', label: 'view.surface', Icon: IconBoxAlignTop },
  { id: 'layer', label: 'view.layer', Icon: IconStack2 },
];
const cameras: ViewSegment<CameraMode>[] = [
  { id: 'flat', label: 'view.flat', Icon: IconSquare },
  { id: 'isometric', label: 'view.isometric', short: 'view.isoShort', Icon: IconCube3dSphere },
  { id: '3d', label: 'view.3d', Icon: IconView360 },
];

function translateSegments<T extends string>(segments: readonly ViewSegment<T>[], t: Translate): Segment<T>[] {
  return segments.map(segment => ({ ...segment, label: t(segment.label), short: segment.short && t(segment.short) }));
}

function LayerField({ layer, onChange }: { layer: number; onChange: (layer: number) => void }) {
  const { t } = useLanguage();
  return <label className="layer-field" title={t('view.activeLayer')}>Z<input type="number" min="1" max={MAX_LAYER}
    aria-label={t('view.activeLayer')} value={layer}
    onChange={event => onChange(Math.max(1, Math.min(MAX_LAYER, Math.trunc(Number(event.target.value)) || 1)))} /></label>;
}

/** Editing plane, active layer and camera. The top bar or the workspace places it, depending on the theme. */
export function ViewControls({ activeLayer, modelHeight, onActiveLayer, mode, onMode }: {
  activeLayer: number | null; modelHeight: number; onActiveLayer: (layer: number | null) => void;
  mode: CameraMode; onMode: (mode: CameraMode) => void;
}) {
  const { t } = useLanguage();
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
    <SegmentedControl className="plane-modes" label={t('view.editingPlane')} caption={t('view.plane')} segments={translateSegments(planes, t)} value={plane} onChange={choosePlane} />
    {layerField}
    <SegmentedControl className="camera-modes" label={t('view.camera')} caption={t('view.caption')} segments={translateSegments(cameras, t)} value={mode} onChange={onMode} />
  </div>;
}
