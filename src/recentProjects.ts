import { PROJECT_STORE, projectDatabase, readProjectStorage } from './projectStorage.ts';

export type RecentProject = { id: string; name: string; filename: string; thumbnail?: string; handle?: FileSystemFileHandle };

const LIST = 'recent';
const LIMIT = 20;

function projectKey(id: string) { return `project:${id}`; }

export async function listRecentProjects() {
  return await readProjectStorage<RecentProject[]>(LIST) ?? [];
}

export async function readRecentProject(id: string) {
  const text = await readProjectStorage<string>(projectKey(id));
  if (text === undefined) throw new Error('This recent project is unavailable. Open its file to add it again.');
  return text;
}

/** Keep the last opened or saved version available across sessions. */
export async function rememberRecentProject(entry: RecentProject, text: string) {
  const db = await projectDatabase();
  return new Promise<RecentProject[]>((resolve, reject) => {
    const transaction = db.transaction(PROJECT_STORE, 'readwrite');
    const store = transaction.objectStore(PROJECT_STORE);
    const request = store.get(LIST);
    let updated: RecentProject[];
    request.onsuccess = () => {
      const previous: RecentProject[] = request.result ?? [];
      const ordered = [entry, ...previous.filter(project => project.id !== entry.id)];
      updated = ordered.slice(0, LIMIT);
      store.put(updated, LIST);
      store.put(text, projectKey(entry.id));
      for (const stale of ordered.slice(LIMIT)) store.delete(projectKey(stale.id));
    };
    transaction.oncomplete = () => resolve(updated);
    transaction.onabort = () => reject(transaction.error);
  });
}
