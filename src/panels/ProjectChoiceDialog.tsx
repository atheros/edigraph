import { useId } from 'react';
import { ProjectDialog } from '../components/ProjectDialog.tsx';
import { useLanguage } from '../i18n/LanguageProvider.tsx';

export type ProjectChoice = {
  kind: 'download' | 'cached' | 'recovery';
  name: string;
  answer: (accept: boolean) => void;
};

export function ProjectChoiceDialog({ kind, name, answer, busy, error }: ProjectChoice & { busy?: boolean; error?: string }) {
  const { t } = useLanguage();
  const id = useId();
  let title = t('project.downloadTitle');
  let detail = t('project.downloadDetail', { name });
  let accept = t('project.downloadConfirm');
  let cancel = t('common.cancel');
  let dismiss: (() => void) | undefined = () => answer(false);
  if (kind === 'recovery') {
    title = t('project.recoverTitle');
    detail = t('project.recoverDetail', { name });
    accept = t('project.recover');
    cancel = t('project.discard');
    dismiss = undefined;
  } else if (kind === 'cached') {
    title = t('project.cachedTitle');
    detail = t('project.cachedDetail', { name });
    accept = t('project.openCopy');
  }
  return <ProjectDialog className="unsaved-dialog" title={id} description={id + '-detail'} onDismiss={dismiss}>
    <header className="project-dialog-heading">
      <h2 id={id} tabIndex={-1} data-dialog-focus>{title}</h2>
      <p id={id + '-detail'}>{detail}</p>
    </header>
    {error && <p className="project-dialog-error" role="alert">{error}</p>}
    <footer className="project-dialog-footer">
      <button type="button" className="project-button" disabled={busy} onClick={() => answer(false)}>{cancel}</button>
      <button type="button" className="project-button project-button-primary" disabled={busy} onClick={() => answer(true)}>{accept}</button>
    </footer>
  </ProjectDialog>;
}
