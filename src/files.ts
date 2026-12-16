import { invoke, isTauri } from '@tauri-apps/api/core';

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

export type ProjectFile =
  | { kind: 'desktop'; path: string; hash: string }
  | { kind: 'browser'; path: string; handle: FileSystemFileHandle; original: string };
type Opened = { file: ProjectFile; text: string };
type PickerOptions = {
  types: { description: string; accept: Record<string, string[]> }[];
  suggestedName?: string; startIn?: FileSystemFileHandle;
};
type Pickers = {
  showOpenFilePicker?: (options: PickerOptions) => Promise<FileSystemFileHandle[]>;
  showSaveFilePicker?: (options: PickerOptions) => Promise<FileSystemFileHandle>;
};

function pickers(): Pickers {
  // Embedded builds (including itch.io) can be denied access to native pickers.
  return window.top === window ? window as Pickers : {};
}

export function canPickProject() {
  return isTauri() || Boolean(pickers().showOpenFilePicker && pickers().showSaveFilePicker);
}

export async function readDesktopProject(path: string): Promise<Opened> {
  const [text, hash] = await invoke<[string, string]>('read_project_file', { path });
  return { file: { kind: 'desktop', path, hash }, text };
}

export async function readBrowserProject(handle: FileSystemFileHandle): Promise<Opened> {
  const text = await (await handle.getFile()).text();
  return { file: { kind: 'browser', path: handle.name, handle, original: text }, text };
}

export async function openProject(filterName: string, defaultPath?: string): Promise<Opened | null> {
  if (isTauri()) {
    const { open } = await import('@tauri-apps/plugin-dialog');
    const path = await open({ defaultPath, filters: [{ name: filterName, extensions: ['edigraph', 'json'] }] });
    return path ? readDesktopProject(path) : null;
  }
  try {
    const [handle] = await pickers().showOpenFilePicker!({
      types: [{ description: filterName, accept: { 'application/json': ['.edigraph', '.json'] } }],
    });
    return readBrowserProject(handle);
  } catch (error) {
    if (error instanceof DOMException && error.name === 'AbortError') return null;
    throw error;
  }
}

export type SaveResult = { file: ProjectFile } | { download: string };

export async function saveProjectFile(bytes: Uint8Array<ArrayBuffer>, suggested: string, current: ProjectFile | undefined,
  saveAs: boolean, filterName: string): Promise<SaveResult | null> {
  if (isTauri()) {
    const active = current?.kind === 'desktop' ? current : undefined;
    let path = active?.path;
    if (!path || saveAs) {
      const { save } = await import('@tauri-apps/plugin-dialog');
      const chosen = await save({ defaultPath: path ?? suggested, filters: [{ name: filterName, extensions: ['edigraph'] }] });
      if (!chosen) return null;
      path = chosen;
    }
    const headers: Record<string, string> = { 'x-edigraph-path': encodeURIComponent(path) };
    if (active && path === active.path) headers['x-edigraph-hash'] = active.hash;
    const hash = await invoke<string>('write_project_file', bytes, { headers });
    return { file: { kind: 'desktop', path, hash } };
  }
  const active = current?.kind === 'browser' ? current : undefined;
  let handle = active?.handle;
  if (!handle || saveAs) {
    const api = pickers();
    if (!api.showSaveFilePicker) {
      await saveBytes(bytes, suggested, 'application/json');
      return { download: suggested };
    }
    try {
      handle = await api.showSaveFilePicker({ suggestedName: active?.path ?? suggested, startIn: active?.handle,
        types: [{ description: filterName, accept: { 'application/json': ['.edigraph'] } }] });
    } catch (error) {
      if (error instanceof DOMException && error.name === 'AbortError') return null;
      throw error;
    }
  }
  const same = active && (handle === active.handle || await handle.isSameEntry(active.handle));
  const stream = await handle.createWritable();
  try {
    if (same && await (await handle.getFile()).text() !== active.original) throw new Error('project-changed');
    await stream.write(bytes);
    await stream.close();
  } catch (error) {
    await stream.abort().catch(() => undefined);
    throw error;
  }
  return { file: { kind: 'browser', path: handle.name, handle, original: new TextDecoder().decode(bytes) } };
}
