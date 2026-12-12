import type { ReactNode } from 'react';
import { IconArrowBackUp, IconArrowForwardUp, IconDeviceFloppy, IconFilePlus, IconFolderOpen } from '@tabler/icons-react';
import { IconButton } from '../components/IconButton.tsx';
import type { Appearance } from '../appearance.ts';
import { useTheme } from '../ThemeContext.ts';
import { ExportMenu, type ExportMenuProps } from './ExportMenu.tsx';
import { SettingsDialog } from './SettingsDialog.tsx';
import type { DesktopMcpSettings } from '../useDesktopMcp.ts';

function SaveState({ saved }: { saved: boolean }) {
  if (saved) return <span className="save-state saved"><span className="save-dot" aria-hidden="true" />Saved</span>;
  return <span className="save-state"><span className="save-dot" aria-hidden="true" />Edited</span>;
}

export function TopBar(props: {
  name: string; onRename: (name: string) => void; saved: boolean;
  onNew: () => void; onOpen: () => void; onSave: () => void;
  canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void;
  exportMenu: ExportMenuProps;
  appearance: Appearance; onAppearance: (appearance: Appearance) => void;
  viewControls: ReactNode;
  mcp: DesktopMcpSettings;
}) {
  const theme = useTheme();
  // Darkroom centers the view controls in the bar, Workshop puts them before Export, and Arcade keeps them in the viewport window.
  let centerControls = null;
  let trailingControls = null;
  if (theme === 'darkroom') centerControls = <div className="topbar-center">{props.viewControls}</div>;
  if (theme === 'workshop') trailingControls = props.viewControls;

  return <header className="topbar">
    <div className="topbar-start">
      <div className="identity"><img className="app-icon" src="/edigraph.svg" alt="" /><span className="brand">Edigraph</span></div>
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
        <SettingsDialog appearance={props.appearance} onChange={props.onAppearance} mcp={props.mcp} />
      </div>
      {trailingControls}
      <ExportMenu {...props.exportMenu} />
    </div>
  </header>;
}
