import type { ReactNode } from 'react';
import { IconRefresh } from '@tabler/icons-react';
import { IconButton } from '../components/IconButton.tsx';
import { Panel } from '../components/Panel.tsx';
import type { DisplayMesh } from '../core/edit-mesh.ts';
import type { PrintMesh } from '../core/print.ts';
import { useTheme } from '../ThemeContext.ts';
import { Viewport, type SceneProps } from '../Viewport.tsx';
import { ProfileForm, type ProfileChange } from './ProfileForm.tsx';

const mm = (value: number) => Number(value.toFixed(2)).toString();

/** Workshop's spec cells: width, height and depth of the exact mesh. */
function DimensionCells({ size }: { size?: number[] }) {
  const labels = ['W', 'H', 'D · mm'];
  return <div className="dimension-cells">{labels.map((label, index) => {
    let value = '—';
    if (size) value = mm(size[index]);
    return <div key={label} className="dimension-cell"><span className="dimension-label">{label}</span><span className="dimension-value">{value}</span></div>;
  })}</div>;
}

function DimensionLine({ size, action }: { size?: number[]; action: ReactNode }) {
  let text = <span className="dims-value">Drag to rotate</span>;
  if (size) text = <><span className="dims-value">{size.map(mm).join(' × ')}</span><span className="dims-unit">mm</span></>;
  return <div className="preview-footer">{text}{action}</div>;
}

export function PrintPanel({ scene, chunks, exact, error, fit, onResetCamera, onProfile }: {
  scene: SceneProps; chunks: Map<string, DisplayMesh>; exact?: PrintMesh; error?: string;
  fit: number; onResetCamera: () => void; onProfile: ProfileChange;
}) {
  const theme = useTheme();
  let state = 'Updating';
  let stateClass = 'preview-state';
  let size: number[] | undefined;
  if (!scene.bounds) state = 'Empty';
  else if (error) state = 'Check geometry';
  else if (exact) {
    state = 'Print-ready';
    stateClass += ' ready';
    size = exact.max.map((value, i) => value - exact.min[i]);
  }
  const badge = <span className={stateClass} role="status">{state}</span>;
  const reset = <IconButton label="Reset print camera" onClick={onResetCamera}><IconRefresh size={15} /></IconButton>;
  let empty = null;
  if (!scene.bounds) empty = <span className="empty-preview">Your model will appear here.</span>;
  let errorMessage = null;
  if (error) errorMessage = <p className="inline-error" role="status">{error}</p>;

  // Where the status badge, the reset button and the dimensions sit differs per theme.
  let headerActions = null;
  let stageOverlay: ReactNode = <div className="preview-overlay">{badge}{reset}</div>;
  let dimensions = <DimensionLine size={size} action={null} />;
  if (theme === 'darkroom') {
    headerActions = badge;
    stageOverlay = null;
    dimensions = <DimensionLine size={size} action={reset} />;
  }
  if (theme === 'workshop') {
    headerActions = reset;
    stageOverlay = <div className="preview-overlay">{badge}</div>;
    dimensions = <DimensionCells size={size} />;
  }

  return <aside className="print-panel" aria-label="Print preview and profile">
    <Panel className="preview-panel" title="Print preview" actions={headerActions}>
      <div className="preview-stage">
        <Viewport {...scene} kind="print" chunks={chunks} exact={exact} mode="3d" activeLayer={null} grid={false} fit={fit} />
        {empty}
        {stageOverlay}
      </div>
      {dimensions}
      {errorMessage}
    </Panel>
    <Panel className="profile-panel" title="Print profile">
      <ProfileForm profile={scene.profile} onChange={onProfile} />
    </Panel>
  </aside>;
}
