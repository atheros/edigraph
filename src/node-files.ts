import { open, unlink } from 'node:fs/promises';

export async function saveNewFile(path: string, bytes: Uint8Array<ArrayBuffer>) {
  const file = await open(path, 'wx');
  try {
    try { await file.writeFile(bytes); }
    finally { await file.close(); }
  } catch (error) {
    await unlink(path).catch(() => undefined);
    throw error;
  }
}
