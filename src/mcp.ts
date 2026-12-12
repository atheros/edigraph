import { open, readFile, unlink } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { McpServer } from '@modelcontextprotocol/server';
import { serveStdio } from '@modelcontextprotocol/server/stdio';
import * as z from 'zod/v4';
import packageInfo from '../package.json' with { type: 'json' };
import { paletteEntries, readProject } from './core/model.ts';
import { buildPrintMesh } from './core/print.ts';
import {
  DEFAULT_THREE_MF_PROFILE, encodeExport, listExportFeatures, prepareExport, THREE_MF_PROFILES, type ExportOptions,
} from './exporters/export.ts';
import { COLOR_MAP_FORMATS, encodeImageMap, HEIGHT_MAP_FORMATS, IMAGE_FORMATS } from './exporters/image.ts';
import { STL_UNITS } from './exporters/stl.ts';

const projectPath = z.string().min(1).describe('Path to a saved Edigraph project.');
const selection = z.strictObject({
  base: z.boolean().optional().describe('Include the base if the print profile enables it.'),
  voxels: z.boolean().optional().describe('Include the voxel relief.'),
  magnetIds: z.array(z.string()).optional().describe('Magnet hole IDs from list_export_features. Pass [] to omit all magnet holes.'),
  loopIds: z.array(z.string()).optional().describe('Keychain loop IDs from list_export_features. Pass [] to omit all loops.'),
});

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

function createServer() {
  const server = new McpServer({ name: packageInfo.name, version: packageInfo.version });
  server.registerTool('list_export_features', {
    title: 'List export features',
    description: 'List the base, voxels, and individual magnet holes and keychain loops available for export from a saved project.',
    inputSchema: z.strictObject({ projectPath }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ projectPath }) => {
    const project = readProject(await readFile(projectPath, 'utf8'));
    const features = listExportFeatures(Boolean(project.cells.length), project.profile, project.features ?? []);
    return { content: [{ type: 'text', text: JSON.stringify(features) }], structuredContent: features };
  });

  server.registerTool('export_model', {
    title: 'Export model',
    description: 'Export selected features from a saved Edigraph project to 3MF or binary STL. All available features are included by default. Magnet holes and keychain loops require the base.',
    inputSchema: z.strictObject({
      projectPath,
      outputPath: z.string().min(1).describe('Path to a new .3mf or .stl file.'),
      format: z.enum(['3mf', 'stl']),
      profile: z.enum(THREE_MF_PROFILES).optional().describe(`3MF only. Defaults to ${DEFAULT_THREE_MF_PROFILE}.`),
      units: z.enum(STL_UNITS).optional().describe('Binary STL only. Defaults to mm.'),
      features: selection.optional(),
    }),
    annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async ({ projectPath, outputPath, format, profile, units, features }) => {
    if (format === '3mf' && units) throw new Error('Units are only configurable for binary STL.');
    if (format === 'stl' && profile) throw new Error('Profiles are only configurable for 3MF.');
    if (extname(outputPath).toLowerCase() !== `.${format}`) throw new Error(`Use a .${format} output path.`);
    const options: ExportOptions = format === 'stl' ? { format, units, features } : { format, profile, features };
    const project = readProject(await readFile(projectPath, 'utf8'));
    const selected = prepareExport(Boolean(project.cells.length), project.profile, project.features ?? [], options);
    const mesh = await buildPrintMesh(project.cells, selected.profile, undefined, selected.includeParts, selected.features, selected.voxels);
    const bytes = encodeExport(mesh, project.name, paletteEntries(project.palette, project.paletteNames), options);
    const path = resolve(outputPath);
    await saveNewFile(path, bytes);
    return {
      content: [{ type: 'text', text: `Exported ${path}` }],
      structuredContent: { outputPath: path, bytesWritten: bytes.byteLength, triangleCount: mesh.triangleCount },
    };
  });

  server.registerTool('export_image', {
    title: 'Export image map',
    description: 'Export a top-down color or height map from a saved Edigraph project. Each pixel represents one voxel column. Formats that cannot store the exact values return an error.',
    inputSchema: z.strictObject({
      projectPath,
      outputPath: z.string().min(1).describe('Path to a new .png or .pgm file.'),
      format: z.enum([...COLOR_MAP_FORMATS, ...HEIGHT_MAP_FORMATS]),
    }),
    annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async ({ projectPath, outputPath, format }) => {
    const { extension } = IMAGE_FORMATS[format];
    if (extname(outputPath).toLowerCase() !== `.${extension}`) throw new Error(`Use a .${extension} output path.`);
    const project = readProject(await readFile(projectPath, 'utf8'));
    const bytes = encodeImageMap(project.cells, format, project.palette);
    const path = resolve(outputPath);
    await saveNewFile(path, bytes);
    return {
      content: [{ type: 'text', text: `Exported ${path}` }],
      structuredContent: { outputPath: path, bytesWritten: bytes.byteLength },
    };
  });
  return server;
}

await serveStdio(createServer);
