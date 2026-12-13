import { useLanguage } from '../i18n/LanguageProvider.tsx';
import { useId } from 'react';
import { IconArrowRight } from '@tabler/icons-react';
import type { Appearance } from '../appearance.ts';
import { ColorSchemeOptions, ThemeOptions } from '../components/AppearanceChoices.tsx';
import { LanguageOptions } from '../components/LanguageOptions.tsx';
import { ProjectDialog } from '../components/ProjectDialog.tsx';

export function WelcomeDialog({ appearance, onAppearance, onContinue}: {
  appearance: Appearance; onAppearance: (value: Appearance) => void; onContinue: () => void;
}) {
  const { t } = useLanguage();
  const id = useId();
  return <ProjectDialog className="welcome-dialog" title={id} description={`${id}-description`}>
    <header className="project-dialog-heading welcome-heading">
      <img className="welcome-icon" src={`${import.meta.env.BASE_URL}edigraph.svg`} alt="" />
      <h2 id={id} tabIndex={-1} data-dialog-focus>{t('welcome.title')}</h2>
      <p id={`${id}-description`}>{t('welcome.description')}</p>
    </header>
    <div className="welcome-appearance">
      <LanguageOptions />
      <ColorSchemeOptions appearance={appearance} onChange={onAppearance} />
      <ThemeOptions appearance={appearance} onChange={onAppearance} label={t('settings.applicationTheme')} />
    </div>
    <footer className="project-dialog-footer">
      <button type="button" className="project-button project-button-primary" onClick={onContinue}>
        {t('common.continue')} <IconArrowRight size={17} aria-hidden="true" />
      </button>
    </footer>
  </ProjectDialog>;
}
