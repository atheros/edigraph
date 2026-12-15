import { useLanguage } from '../i18n/LanguageProvider.tsx';
import { useId } from 'react';
import { ProjectDialog } from '../components/ProjectDialog.tsx';

export function UnsavedProjectDialog({ name, quitting, busy, error, onCancel, onDiscard, onSave }: {
  name: string; quitting: boolean; busy: boolean; error: string; onCancel: () => void; onDiscard: () => void; onSave: () => void;
}) {
  const { t } = useLanguage();
  const id = useId();
  let onDismiss: (() => void) | undefined;
  if (!busy) onDismiss = onCancel;
  const heading = quitting ? t('project.saveBeforeQuit') : t('project.saveChanges');

  return <ProjectDialog className="unsaved-dialog" title={id} description={`${id}-description`} onDismiss={onDismiss}>
    <header className="project-dialog-heading">
      <h2 id={id} tabIndex={-1} data-dialog-focus>{heading}</h2>
      <p id={`${id}-description`}>{t('project.unsaved', { name: name || t('project.untitled') })}</p>
    </header>
    {error && <p className="project-dialog-error" role="alert">{error}</p>}
    <footer className="project-dialog-footer">
      <button type="button" className="project-button" disabled={busy} onClick={onCancel}>{t('common.cancel')}</button>
      <button type="button" className="project-button" disabled={busy} onClick={onDiscard}>{t('project.discard')}</button>
      <button type="button" className="project-button project-button-primary" disabled={busy} onClick={onSave}>{t('common.save')}</button>
    </footer>
  </ProjectDialog>;
}
