import { useLanguage } from '../i18n/LanguageProvider.tsx';
import type { ReactNode } from 'react';
import { IconArrowBackUp, IconArrowForwardUp, IconFilePlus, IconFolderOpen } from '@tabler/icons-react';
import { SaveIndicator, SaveMenu, type SaveState } from './SaveMenu.tsx';
import { IconButton } from '../components/IconButton.tsx';
import type { Appearance } from '../appearance.ts';
import { useTheme } from '../ThemeContext.ts';
import { ExportMenu, type ExportMenuProps } from './ExportMenu.tsx';
import { SettingsDialog } from './SettingsDialog.tsx';
import type { DesktopMcpSettings } from '../useDesktopMcp.ts';

export function TopBar(props: {
  name: string; onRename: (name: string) => void; saveState: SaveState; path?: string; busy: boolean;
  onNew: () => void; onOpen: () => void; onSave: (saveAs: boolean) => void;
  canUndo: boolean; canRedo: boolean; onUndo: () => void; onRedo: () => void;
  exportMenu: ExportMenuProps;
  appearance: Appearance; onAppearance: (appearance: Appearance) => void;
  viewControls: ReactNode;
  mcp: DesktopMcpSettings;
}) {
  const { t } = useLanguage();
  const theme = useTheme();
  // Darkroom centers the view controls in the bar, Workshop puts them before Export, and Arcade keeps them in the viewport window.
  let centerControls = null;
  let trailingControls = null;
  if (theme === 'darkroom') centerControls = <div className="topbar-center">{props.viewControls}</div>;
  if (theme === 'workshop') trailingControls = props.viewControls;

  return <header className="topbar">
    <div className="topbar-start">
      <div className="identity"><img className="app-icon" src={`${import.meta.env.BASE_URL}edigraph.svg`} alt="" /><span className="brand">Edigraph</span></div>
      <div className="document">
        <span className="crumb-separator" aria-hidden="true">/</span>
        <input className="project-name" aria-label={t('project.name')} value={props.name} size={Math.max(8, props.name.length + 1)}
          onChange={event => props.onRename(event.target.value)} />
        <SaveIndicator state={props.saveState} path={props.path} />
      </div>
    </div>
    {centerControls}
    <div className="topbar-actions">
      <div className="file-actions">
        <IconButton label={t('project.new')} onClick={props.onNew}><IconFilePlus size={18} /></IconButton>
        <IconButton label={t('project.openShortcut')} onClick={props.onOpen}><IconFolderOpen size={18} /></IconButton>
        <SaveMenu onSave={props.onSave} busy={props.busy} />
      </div>
      <div className="history-actions">
        <IconButton label={t('edit.undo')} onClick={props.onUndo} disabled={!props.canUndo}><IconArrowBackUp size={18} /></IconButton>
        <IconButton label={t('edit.redo')} onClick={props.onRedo} disabled={!props.canRedo}><IconArrowForwardUp size={18} /></IconButton>
        <SettingsDialog appearance={props.appearance} onChange={props.onAppearance} mcp={props.mcp} />
      </div>
      {trailingControls}
      <ExportMenu {...props.exportMenu} />
    </div>
  </header>;
}
