import type { ReactNode } from 'react';
import { IconArrowBackUp, IconArrowForwardUp, IconCube, IconDeviceFloppy, IconFilePlus, IconFolderOpen } from '@tabler/icons-react';
import { IconButton } from '../components/IconButton.tsx';
import type { Appearance } from '../appearance.ts';
import type { ExportFeatures, ExportOptions } from '../exporters/export.ts';
import { useTheme } from '../ThemeContext.ts';
import { ExportMenu } from './ExportMenu.tsx';
import { SettingsMenu } from './SettingsMenu.tsx';

function SaveState({ saved }: { saved: boolean }) {
  if (saved) return <span className="save-state saved"><span className="save-dot" aria-hidden="true" />Saved</span>;
  return <span className="save-state"><span className="save-dot" aria-hidden="true" />Edited</span>;
}

export function TopBar(props: {
  name: string; onRename: (name: string) => void; saved: boolean;
  onNew: () => void; onOpen: () => void; onSave: () => void;
  canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void;
  exportFeatures: ExportFeatures; exporting: boolean; onExport: (options: ExportOptions) => void;
  appearance: Appearance; onAppearance: (appearance: Appearance) => void;
  viewControls: ReactNode;
}) {
  const theme = useTheme();
  // Darkroom centers the view controls in the bar, Workshop puts them before Export, and Arcade keeps them in the viewport window.
  let centerControls = null;
  let trailingControls = null;
  if (theme === 'darkroom') centerControls = <div className="topbar-center">{props.viewControls}</div>;
  if (theme === 'workshop') trailingControls = props.viewControls;

  return <header className="topbar">
    <div className="topbar-start">
      <div className="identity"><span className="app-icon"><IconCube size={17} stroke={2} /></span><span className="brand">Edigraph</span></div>
      <div className="document">
        <span className="crumb-separator" aria-hidden="true">/</span>
        <input className="project-name" aria-label="Project name" value={props.name} size={Math.max(8, props.name.length + 1)}
          onChange={event => props.onRename(event.target.value)} />
        <SaveState saved={props.saved} />
      </div>
    </div>
    {centerControls}
    <div className="topbar-actions">
      <div className="file-actions">
        <IconButton label="New project" onClick={props.onNew}><IconFilePlus size={18} /></IconButton>
        <IconButton label="Open project (Ctrl+O)" onClick={props.onOpen}><IconFolderOpen size={18} /></IconButton>
        <IconButton label="Save project (Ctrl+S)" onClick={props.onSave}><IconDeviceFloppy size={18} /></IconButton>
      </div>
      <div className="history-actions">
        <IconButton label="Undo (Ctrl+Z)" onClick={props.onUndo} disabled={!props.canUndo}><IconArrowBackUp size={18} /></IconButton>
        <IconButton label="Redo (Ctrl+Y)" onClick={props.onRedo} disabled={!props.canRedo}><IconArrowForwardUp size={18} /></IconButton>
        <SettingsMenu appearance={props.appearance} onChange={props.onAppearance} />
      </div>
      {trailingControls}
      <ExportMenu features={props.exportFeatures} exporting={props.exporting} onExport={props.onExport} />
    </div>
  </header>;
}
