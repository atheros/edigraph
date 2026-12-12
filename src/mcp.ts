import { open, readFile, unlink } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import { paletteEntries, readProject } from './core/model.ts';
import { buildPrintMesh } from './core/print.ts';
import { encodeExport, prepareExport } from './exporters/export.ts';
import { encodeImageMap } from './exporters/image.ts';
import { createExportServer } from './mcp-exports.ts';

async function saveNewFile(path: string, bytes: Uint8Array<ArrayBuffer>) {
  const file = await open(path, 'wx');
  try {
    try { await file.writeFile(bytes); }
    finally { await file.close(); }
  } catch (error) {
    await unlink(path).catch(() => undefined);
    throw error;
  }
}

await serveStdio(() => createExportServer({
  currentProject: false,
  async snapshot(path) {
    if (!path) throw new Error('Supply a saved project path.');
    return { project: readProject(await readFile(path, 'utf8')) };
  },
  hasExtension: (path, extension) => extname(path).toLowerCase() === `.${extension}`,
  async write(outputPath, bytes) {
    const path = resolve(outputPath);
    await saveNewFile(path, bytes);
    return path;
  },
  async model({ project }, options) {
    const selected = prepareExport(Boolean(project.cells.length), project.profile, project.features ?? [], options);
    const mesh = await buildPrintMesh(project.cells, selected.profile, undefined, selected.includeParts, selected.features, selected.voxels);
    const bytes = encodeExport(mesh, project.name, paletteEntries(project.palette, project.paletteNames), options);
    return { bytes, triangleCount: mesh.triangleCount };
  },
  async image({ project }, format) {
    return encodeImageMap(project.cells, format, project.palette);
  },
}));
