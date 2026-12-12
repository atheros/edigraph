import { useId } from 'react';
import { ProjectDialog } from '../components/ProjectDialog.tsx';

export function UnsavedProjectDialog({ name, busy, error, onCancel, onDiscard, onSave }: {
  name: string; busy: boolean; error: string; onCancel: () => void; onDiscard: () => void; onSave: () => void;
}) {
  const id = useId();
  let onDismiss: (() => void) | undefined;
  if (!busy) onDismiss = onCancel;

  return <ProjectDialog className="unsaved-dialog" title={id} description={`${id}-description`} onDismiss={onDismiss}>
    <header className="project-dialog-heading">
      <h2 id={id} tabIndex={-1} data-dialog-focus>Save your changes?</h2>
      <p id={`${id}-description`}>“{name || 'Untitled'}” has unsaved changes.</p>
    </header>
    {error && <p className="project-dialog-error" role="alert">{error}</p>}
    <footer className="project-dialog-footer">
      <button type="button" className="project-button" disabled={busy} onClick={onCancel}>Cancel</button>
      <button type="button" className="project-button" disabled={busy} onClick={onDiscard}>Discard changes</button>
      <button type="button" className="project-button project-button-primary" disabled={busy} onClick={onSave}>Save</button>
    </footer>
  </ProjectDialog>;
}
