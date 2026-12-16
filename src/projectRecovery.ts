import { invoke, isTauri } from '@tauri-apps/api/core';
import { readProject, writeProject, type Project } from './core/model.ts';
import { PROJECT_STORE, projectDatabase, readProjectStorage } from './projectStorage.ts';

export const AUTOSAVE_DELAY = 3_000;
export const MAX_RECOVERY_DELAY = 30_000;
export type Recovery = { project: Project; source?: string };
const RECOVERY_KEY = 'recovery';
let pending = Promise.resolve();

export async function readRecovery(): Promise<Recovery | undefined> {
  const text = isTauri()
    ? await invoke<string | null>('read_project_recovery')
    : await readProjectStorage<string>(RECOVERY_KEY);
  if (text == null) return;
  // Older recovery files contain only the project.
  const { recoverySource: source, ...project } = readProject(text) as Project & { recoverySource?: unknown };
  return { project, source: typeof source === 'string' ? source : undefined };
}

// A manual save or discard must run after any autosave already writing.
function enqueue(operation: () => Promise<void>) {
  const result = pending.then(operation);
  pending = result.catch(() => undefined);
  return result;
}

async function updateBrowserRecovery(text?: string) {
  const db = await projectDatabase();
  return new Promise<void>((resolve, reject) => {
    const transaction = db.transaction(PROJECT_STORE, 'readwrite');
    const store = transaction.objectStore(PROJECT_STORE);
    if (text === undefined) store.delete(RECOVERY_KEY);
    else store.put(text, RECOVERY_KEY);
    transaction.oncomplete = () => resolve();
    transaction.onabort = () => reject(transaction.error);
  });
}

export function writeRecovery(project: Project, source?: string) {
  return enqueue(() => {
    const snapshot = { ...project, recoverySource: source };
    const bytes = writeProject(snapshot);
    if (isTauri()) return invoke<void>('write_project_recovery', bytes);
    return updateBrowserRecovery(new TextDecoder().decode(bytes));
  });
}

export function clearRecovery() {
  return enqueue(() => {
    if (isTauri()) return invoke<void>('clear_project_recovery');
    return updateBrowserRecovery();
  });
}
