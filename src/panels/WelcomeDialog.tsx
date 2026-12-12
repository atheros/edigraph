import { useId } from 'react';
import { IconArrowRight } from '@tabler/icons-react';
import type { Appearance } from '../appearance.ts';
import { ColorSchemeOptions, ThemeOptions } from '../components/AppearanceChoices.tsx';
import { ProjectDialog } from '../components/ProjectDialog.tsx';

export function WelcomeDialog({ appearance, onAppearance, onContinue }: {
  appearance: Appearance; onAppearance: (value: Appearance) => void; onContinue: () => void;
}) {
  const id = useId();
  return <ProjectDialog className="welcome-dialog" title={id} description={`${id}-description`}>
    <header className="project-dialog-heading welcome-heading">
      <img className="welcome-icon" src="/edigraph.svg" alt="" />
      <h2 id={id} tabIndex={-1} data-dialog-focus>Welcome to Edigraph</h2>
      <p id={`${id}-description`}>Create printable pixel-art reliefs. Choose how your workspace looks to get started.</p>
    </header>
    <div className="welcome-appearance">
      <ColorSchemeOptions appearance={appearance} onChange={onAppearance} />
      <ThemeOptions appearance={appearance} onChange={onAppearance} label="Application theme" />
    </div>
    <footer className="project-dialog-footer">
      <button type="button" className="project-button project-button-primary" onClick={onContinue}>
        Continue <IconArrowRight size={17} aria-hidden="true" />
      </button>
    </footer>
  </ProjectDialog>;
}
