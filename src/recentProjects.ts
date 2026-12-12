export type RecentProject = { id: string; name: string; filename: string; thumbnail?: string };

const STORE = 'projects';
const LIST = 'recent';
const LIMIT = 20;
let connection: Promise<IDBDatabase> | undefined;

function database() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('edigraph', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return connection;
}

function projectKey(id: string) { return `project:${id}`; }

async function get<T>(key: string) {
  const db = await database();
  return new Promise<T | undefined>((resolve, reject) => {
    const request = db.transaction(STORE).objectStore(STORE).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function listRecentProjects() {
  return await get<RecentProject[]>(LIST) ?? [];
}

export async function readRecentProject(id: string) {
  const text = await get<string>(projectKey(id));
  if (text === undefined) throw new Error('This recent project is unavailable. Open its file to add it again.');
  return text;
}

/** Keep the last opened or saved version available across sessions. */
export async function rememberRecentProject(entry: RecentProject, text: string) {
  const db = await database();
  return new Promise<RecentProject[]>((resolve, reject) => {
    const transaction = db.transaction(STORE, 'readwrite');
    const store = transaction.objectStore(STORE);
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
