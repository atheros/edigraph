import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import jpeg from 'jpeg-js';
import { paletteEntries, readProject, VoxelModel, type Profile } from './core/model.ts';
import { buildPrintMesh, printPreviewInfo } from './core/print.ts';
import { encodeImageMap, jpegMapRaster } from './exporters/image.ts';
import { exportProject } from './exporters/project-export.ts';
import { primaryColor, projectFromModel, type ProjectEditor } from './mcp-project.ts';
import { createEdigraphServer } from './mcp-server.ts';
import { saveNewFile } from './node-files.ts';

await serveStdio(() => {
  let document: { model: VoxelModel; name: string; profile: Profile } | undefined;
  let revision = 0;
  let savedRevision = 0;

  function openDocument() {
    if (!document) throw new Error('Load or create a project first.');
    return document;
  }

  const editor: ProjectEditor = {
    snapshot() {
      const { model, name, profile } = openDocument();
      return { project: projectFromModel(model, name, profile), documentKey: String(revision), dirty: revision !== savedRevision };
    },
    markSaved(key) {
      if (key === String(revision)) savedRevision = revision;
    },
    load(project, replaceUnsaved) {
      if (!replaceUnsaved && revision !== savedRevision) throw new Error('Save the current document or set replaceUnsaved to true.');
      const model = new VoxelModel(project.cells, undefined, project.features, paletteEntries(project.palette, project.paletteNames));
      document = { model, name: project.name, profile: project.profile };
      savedRevision = ++revision;
    },
    inspect: () => openDocument().model,
    edit(operation) {
      const current = openDocument();
      const { model, name, profile } = current;
      const before = model.revision;
      const palette = model.palette;
      const result = operation({
        model, profile, primaryColor: primaryColor(model),
        setName: name => { current.name = name; },
        setProfile: profile => { current.profile = profile; },
        paletteChanged(change, side) {
          const entry = change[side];
          if (change.recolorsBase && entry) current.profile = { ...current.profile, baseColor: entry.color };
        },
        voxelsChanged() {},
      });
      if (model.revision !== before || model.palette !== palette || current.name !== name || current.profile !== profile) revision++;
      return result;
    },
  };

  return createEdigraphServer({
    editor,
    async snapshot(path) {
      if (!path) return editor.snapshot();
      return { project: readProject(await readFile(path, 'utf8')) };
    },
    hasExtension: (path, extension) => extname(path).toLowerCase() === `.${extension}`,
    async write(outputPath, bytes) {
      const path = resolve(outputPath);
      await saveNewFile(path, bytes);
      return path;
    },
    model: ({ project }, options) => exportProject(project, options),
    async image({ project }, format) {
      if (format === 'color-jpeg' || format === 'height-jpeg') {
        return new Uint8Array(jpeg.encode(jpegMapRaster(project.cells, format), 95).data);
      }
      return encodeImageMap(project.cells, format, project.palette);
    },
    async preview({ project }, includeMesh) {
      const mesh = await buildPrintMesh(project.cells, project.profile, undefined, false, project.features);
      return printPreviewInfo(mesh, includeMesh);
    },
  });
});
