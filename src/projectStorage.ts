export const PROJECT_STORE = 'projects';
let connection: Promise<IDBDatabase> | undefined;

export function projectDatabase() {
  connection ??= new Promise<IDBDatabase>((resolve, reject) => {
    const request = indexedDB.open('edigraph', 1);
    request.onupgradeneeded = () => request.result.createObjectStore(PROJECT_STORE);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
  return connection;
}

export async function readProjectStorage<T>(key: string) {
  const db = await projectDatabase();
  return new Promise<T | undefined>((resolve, reject) => {
    const request = db.transaction(PROJECT_STORE).objectStore(PROJECT_STORE).get(key);
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}
