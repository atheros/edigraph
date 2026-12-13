import { useLanguage } from '../i18n/LanguageProvider.tsx';
import type { ReactNode } from 'react';
import { IconRefresh } from '@tabler/icons-react';
import { IconButton } from '../components/IconButton.tsx';
import { Panel } from '../components/Panel.tsx';
import type { DisplayMesh } from '../core/edit-mesh.ts';
import type { PrintMesh } from '../core/print.ts';
import { useTheme } from '../ThemeContext.ts';
import { Viewport, type SceneProps } from '../Viewport.tsx';
import { ProfileForm, type ProfileChange } from './ProfileForm.tsx';

/** Workshop's spec cells: width, height and depth of the exact mesh. */
function DimensionCells({ size }: { size?: number[] }) {
  const { t, number } = useLanguage();
  const labels = [t('print.widthShort'), t('print.heightShort'), t('print.depthShort')];
  return <div className="dimension-cells">{labels.map((label, index) => {
    let value = '—';
    if (size) value = number(size[index]);
    return <div key={label} className="dimension-cell"><span className="dimension-label">{label}</span><span className="dimension-value">{value}</span></div>;
  })}</div>;
}

function DimensionLine({ size, action }: { size?: number[]; action: ReactNode }) {
  const { t, number } = useLanguage();
  let text = <span className="dims-value">{t('print.dragRotate')}</span>;
  if (size) text = <><span className="dims-value">{size.map(number).join(' × ')}</span><span className="dims-unit">mm</span></>;
  return <div className="preview-footer">{text}{action}</div>;
}

export function PrintPanel({ scene, chunks, exact, error, hasFeatureError, fit, onResetCamera, onProfile, properties }: {
  scene: SceneProps; chunks: Map<string, DisplayMesh>; exact?: PrintMesh; error?: string; hasFeatureError: boolean;
  fit: number; onResetCamera: () => void; onProfile: ProfileChange; properties?: ReactNode;
}) {
  const { t } = useLanguage();
  const theme = useTheme();
  let state = t('print.updating');
  let stateClass = 'preview-state';
  let size: number[] | undefined;
  if (!scene.bounds) state = t('print.empty');
  else if (error) state = t('print.check');
  else if (exact) {
    state = t('print.ready');
    stateClass += ' ready';
    size = exact.max.map((value, i) => value - exact.min[i]);
  }
  const errorTitle = hasFeatureError ? error : undefined;
  const badge = <span className={stateClass} role="status" title={errorTitle}>{state}</span>;
  const reset = <IconButton label={t('print.reset')} onClick={onResetCamera}><IconRefresh size={15} /></IconButton>;
  let empty = null;
  if (!scene.bounds) empty = <span className="empty-preview">{t('print.noModel')}</span>;
  let errorMessage = null;
  if (error && !hasFeatureError) errorMessage = <p className="inline-error" role="status">{error}</p>;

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

  let inspector = properties;
  let label = t('print.andProperties');
  if (!properties) {
    inspector = <Panel className="profile-panel" title={t('print.profile')}>
      <ProfileForm profile={scene.profile} onChange={onProfile} />
    </Panel>;
    label = t('print.andProfile');
  }
  return <aside className="print-panel" aria-label={label}>
    <Panel className="preview-panel" title={t('print.preview')} actions={headerActions}>
      <div className="preview-stage">
        <Viewport {...scene} kind="print" chunks={chunks} exact={exact} mode="3d" activeLayer={null} grid={false} fit={fit} />
        {empty}
        {stageOverlay}
      </div>
      {dimensions}
      {errorMessage}
    </Panel>
    {inspector}
  </aside>;
}
