import { useLanguage } from '../i18n/LanguageProvider.tsx';
import { useState, type ReactNode } from 'react';
import { IconGrid3x3, IconView360, IconZoomScan } from '@tabler/icons-react';
import { IconButton } from '../components/IconButton.tsx';
import { Panel } from '../components/Panel.tsx';
import { colorAt, type Color, type Tool } from '../core/model.ts';
import { isFeatureTool } from '../core/features.ts';
import type { DisplayMesh } from '../core/edit-mesh.ts';
import type { BackingOutline } from '../core/print.ts';
import { isSelectionTool, type SelectionOverlay } from '../core/selection.ts';
import type { ReferenceImage, ReferenceImageRect } from '../referenceImage.ts';
import { useTheme } from '../ThemeContext.ts';
import { Viewport, type CameraMode, type FeatureEditing, type FeatureError, type SceneProps, type SelectionStrokeHandler, type StrokeHandler, type Target } from '../Viewport.tsx';
import { hexLabel } from './Palette.tsx';

function CursorChip({ hover, color }: { hover?: Target; color?: Color }) {
  if (!hover) return null;
  let sample = null;
  if (color) {
    sample = <><span className="cursor-separator" aria-hidden="true">|</span>
      <span className="cursor-color"><span className="cursor-swatch" style={{ background: color }} />{hexLabel(color)}</span></>;
  }
  return <div className="cursor-chip" role="status">
    <span className="cursor-x">X {hover.x}</span><span>Y {hover.y}</span><span>Z {hover.z + 1}</span>{sample}
  </div>;
}

/** Workshop's status cells: active tool and the colors on each mouse button. */
function StatusCells({ tool, slots }: { tool: Tool; slots: [Color, Color] }) {
  const { t } = useLanguage();
  if (isSelectionTool(tool) || isFeatureTool(tool) || tool === 'move' || tool === 'cursor') {
    return <span className="status-cell">{t('workspace.tool', { tool: t(`tool.${tool}`) })}</span>;
  }
  return <>
    <span className="status-cell">{t('workspace.tool', { tool: t(`tool.${tool}`) })}</span>
    {slots.map((color, index) => <span key={index} className="status-cell">
      <span className="status-swatch" style={{ background: color }} />{[t('mouse.left'), t('mouse.right')][index]} {hexLabel(color)}</span>)}
  </>;
}

/** Mouse hints over the Darkroom stage. Orbiting only exists in the 3D view. */
function DarkroomHint({ orbit, tool }: { orbit: boolean; tool: Tool }) {
  const { t } = useLanguage();
  let orbitHint = null;
  if (orbit) orbitHint = <span><kbd>Alt</kbd> {t('workspace.dragOrbit')}</span>;
  let mouseHint: ReactNode = <><span><kbd>{t('mouse.left')}</kbd> {t('workspace.colorOne')}</span><span><kbd>{t('mouse.right')}</kbd> {t('workspace.colorTwo')}</span></>;
  if (isSelectionTool(tool) || tool === 'cursor') mouseHint = <span><kbd>{t('mouse.left')}</kbd> {t('workspace.select')}</span>;
  if (isFeatureTool(tool)) mouseHint = <span><kbd>{t('mouse.left')}</kbd> {t('workspace.place')}</span>;
  if (tool === 'move') mouseHint = <span><kbd>{t('mouse.left')}</kbd> {t('workspace.move')}</span>;
  return <div className="workspace-hint" aria-hidden="true">
    {mouseHint}<span><kbd>Shift</kbd> {t('workspace.dragPan')}</span>{orbitHint}
  </div>;
}

/** Mouse hints in the Arcade viewport footer. Orbiting only exists in the 3D view. */
function ArcadeHint({ orbit }: { orbit: boolean }) {
  const { t } = useLanguage();
  let orbitHint = null;
  if (orbit) orbitHint = <span>{t('workspace.arcadeOrbit')}</span>;
  return <span className="workspace-hint"><span>{t('workspace.arcadePan')}</span>{orbitHint}</span>;
}

export function Workspace({ scene, name, full, sliced, mode, activeLayer, grid, onGrid, orbitTool, onOrbitTool,
  fit, onFit, onStroke, onSelectionStroke, selection, selectionOptions, selectionActions, featureEditing, featureError, backing,
  reference, editingReference, onReferenceTransform, onLoadReference, referenceControls, tool, slots, viewControls }: {
  scene: SceneProps; name: string; full: Map<string, DisplayMesh>; sliced: Map<string, DisplayMesh>;
  mode: CameraMode; activeLayer: number | null; grid: boolean; onGrid: () => void;
  orbitTool: boolean; onOrbitTool: () => void; fit: number; onFit: () => void; onStroke: StrokeHandler;
  onSelectionStroke: SelectionStrokeHandler; selection: SelectionOverlay; selectionOptions: ReactNode; selectionActions: ReactNode;
  featureEditing: FeatureEditing;
  featureError?: FeatureError;
  backing?: BackingOutline;
  reference?: ReferenceImage; editingReference: boolean; referenceControls: ReactNode;
  onReferenceTransform: (rect: Partial<ReferenceImageRect>) => void;
  onLoadReference: (file: File) => void;
  tool: Tool; slots: [Color, Color]; viewControls: ReactNode;
}) {
  const { t } = useLanguage();
  const theme = useTheme();
  const [zoom, setZoom] = useState(100);
  const [hover, setHover] = useState<Target>();
  const [dropping, setDropping] = useState(false);

  let panelClass = 'workspace';
  let dropHint = null;
  if (dropping) {
    panelClass += ' reference-drop-active';
    dropHint = <div className="reference-drop-hint" role="status">{t('reference.drop')}</div>;
  }

  let chunks = full;
  if (activeLayer !== null) chunks = sliced;
  let stageClass = 'workspace-stage';
  if (tool === 'cursor') stageClass += ' cursor-active';
  if (tool === 'move' && selection.spans.length) stageClass += ' move-active';
  if (orbitTool) stageClass += ' orbit-active';
  let referenceHint = null;
  if (editingReference && reference) {
    stageClass += ' move-active';
    const width = Number((reference.width / scene.profile.pitch).toFixed(2));
    const height = Number((reference.height / scene.profile.pitch).toFixed(2));
    referenceHint = <div className="reference-edit-bar">
      <span role="status">{t('reference.resize')}</span>
      <span className="reference-size">{t('reference.size', { width, height })}</span>
    </div>;
  }
  let empty = null;
  if (!scene.bounds && !reference && tool === 'deposit') empty = <div className="empty-workspace">{t('workspace.empty')}</div>;
  let hoverColor: Color | undefined;
  if (hover) hoverColor = colorAt(scene.model.get(hover.x, hover.y), hover.z);

  let orbitButton = null;
  if (mode === '3d') {
    orbitButton = <IconButton label={t('workspace.orbitShortcut')} active={orbitTool} onClick={onOrbitTool}><IconView360 size={17} /></IconButton>;
  }

  // Arcade keeps the view controls in the viewport window; Darkroom floats its extras over the stage.
  let toolbar = null;
  let stageOverlay = null;
  let footerOrbit = orbitButton;
  let footerExtras = null;
  let overlayHint = null;
  if (theme === 'arcade') {
    toolbar = <div className="workspace-toolbar">{viewControls}</div>;
    footerExtras = <ArcadeHint orbit={mode === '3d'} />;
  }
  if (theme === 'darkroom') {
    stageOverlay = <div className="stage-actions">{orbitButton}</div>;
    footerOrbit = null;
    if (!editingReference) overlayHint = <DarkroomHint orbit={mode === '3d'} tool={tool} />;
  }
  if (theme === 'workshop' && !editingReference) footerExtras = <StatusCells tool={tool} slots={slots} />;

  return <Panel className={panelClass} title={t('workspace.title', { name })}
    onDragOver={event => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'copy';
      setDropping(true);
    }}
    onDragLeave={event => {
      if (!(event.relatedTarget instanceof Node && event.currentTarget.contains(event.relatedTarget))) setDropping(false);
    }}
    onDrop={event => {
      if (!event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      setDropping(false);
      const file = event.dataTransfer.files[0];
      if (file) onLoadReference(file);
    }}>
    {toolbar}
    <div className="workspace-selection">{selectionOptions}{selectionActions}</div>
    {referenceHint}
    <div className={stageClass}>
      <Viewport {...scene} kind="workspace" chunks={chunks} mode={mode} activeLayer={activeLayer} grid={grid} fit={fit}
        orbitTool={orbitTool} onStroke={onStroke} onSelectionStroke={onSelectionStroke} selection={selection}
        featureEditing={featureEditing} featureError={featureError} backing={backing}
        reference={reference} editingReference={editingReference} onReferenceTransform={onReferenceTransform}
        onHover={setHover} onZoom={setZoom} />
      {empty}
      {dropHint}
      <CursorChip hover={hover} color={hoverColor} />
      {stageOverlay}
      {overlayHint}
    </div>
    <footer className="workspace-footer">
      <button className="fit-button" onClick={onFit}><IconZoomScan size={15} />{t('workspace.fit')}</button>
      <IconButton label={t('workspace.gridShortcut')} active={grid} onClick={onGrid}><IconGrid3x3 size={15} /></IconButton>
      {referenceControls}
      <span className="zoom-label"><span className="zoom-caption">{t('workspace.zoom')} </span>{zoom}%</span>
      {footerOrbit}
      {footerExtras}
    </footer>
  </Panel>;
}
