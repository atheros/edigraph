import { isTauri } from '@tauri-apps/api/core';

export async function saveBytes(bytes: Uint8Array<ArrayBuffer>, name: string, mime: string): Promise<string | null> {
  if (isTauri()) {
    const [{ save }, { writeFile }] = await Promise.all([import('@tauri-apps/plugin-dialog'), import('@tauri-apps/plugin-fs')]);
    const extension = name.split('.').at(-1)!;
    const path = await save({ defaultPath: name, filters: [{ name: extension.toUpperCase(), extensions: [extension] }] });
    if (!path) return null;
    await writeFile(path, bytes);
    return path;
  }
  const url = URL.createObjectURL(new Blob([bytes], { type: mime }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = name;
  anchor.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
  return name;
}

export async function openNativeProject(filterName: string): Promise<{ path: string; text: string } | null> {
  const [{ open }, { readTextFile }] = await Promise.all([import('@tauri-apps/plugin-dialog'), import('@tauri-apps/plugin-fs')]);
  const path = await open({ filters: [{ name: filterName, extensions: ['edigraph', 'json'] }] });
  return path ? { path, text: await readTextFile(path) } : null;
}
