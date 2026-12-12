import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import packageInfo from '../package.json' with { type: 'json' };
import type { Project } from './core/model.ts';
import {
  DEFAULT_THREE_MF_PROFILE, listExportFeatures, THREE_MF_PROFILES, type ExportOptions,
} from './exporters/export.ts';
import { COLOR_MAP_FORMATS, HEIGHT_MAP_FORMATS, IMAGE_FORMATS, type ImageFormat } from './exporters/image.ts';
import { STL_UNITS } from './exporters/stl.ts';

const projectPath = z.string().min(1).describe('Path to a saved Edigraph project.');
const selection = z.strictObject({
  base: z.boolean().optional().describe('Include the base if the print profile enables it.'),
  voxels: z.boolean().optional().describe('Include the voxel relief.'),
  magnetIds: z.array(z.string()).optional().describe('Magnet hole IDs from list_export_features. Pass [] to omit all magnet holes.'),
  loopIds: z.array(z.string()).optional().describe('Keychain loop IDs from list_export_features. Pass [] to omit all loops.'),
});

export type ProjectSnapshot = { project: Project; key?: string };
type ModelExport = { bytes: Uint8Array<ArrayBuffer>; triangleCount: number };
type ExportAccess = {
  currentProject: boolean;
  snapshot: (path?: string) => Promise<ProjectSnapshot>;
  hasExtension: (path: string, extension: string) => boolean;
  write: (path: string, bytes: Uint8Array<ArrayBuffer>) => Promise<string>;
  model: (snapshot: ProjectSnapshot, options: ExportOptions) => Promise<ModelExport>;
  image: (snapshot: ProjectSnapshot, format: ImageFormat) => Promise<Uint8Array<ArrayBuffer>>;
};

export function createExportServer(access: ExportAccess) {
  const server = new McpServer({ name: packageInfo.name, version: packageInfo.version });
  const pathSchema = access.currentProject
    ? projectPath.optional().describe('Absolute local path to a saved project. Omit to use the open document.')
    : projectPath;
  const source = access.currentProject ? 'the open document or a saved project' : 'a saved Edigraph project';

  server.registerTool('list_export_features', {
    title: 'List export features',
    description: `List the base, voxels, and individual magnet holes and keychain loops available for export from ${source}.`,
    inputSchema: z.strictObject({ projectPath: pathSchema }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ projectPath }) => {
    const { project } = await access.snapshot(projectPath);
    const features = listExportFeatures(Boolean(project.cells.length), project.profile, project.features ?? []);
    return { content: [{ type: 'text', text: JSON.stringify(features) }], structuredContent: features };
  });

  server.registerTool('export_model', {
    title: 'Export model',
    description: `Export selected features from ${source} to 3MF or binary STL. All available features are included by default. Magnet holes and keychain loops require the base.`,
    inputSchema: z.strictObject({
      projectPath: pathSchema,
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
    if (!access.hasExtension(outputPath, format)) throw new Error(`Use a .${format} output path.`);
    const options: ExportOptions = format === 'stl' ? { format, units, features } : { format, profile, features };
    const { bytes, triangleCount } = await access.model(await access.snapshot(projectPath), options);
    const path = await access.write(outputPath, bytes);
    return {
      content: [{ type: 'text', text: `Exported ${path}` }],
      structuredContent: { outputPath: path, bytesWritten: bytes.byteLength, triangleCount },
    };
  });

  server.registerTool('export_image', {
    title: 'Export image map',
    description: `Export a top-down color or height map from ${source}. Each pixel represents one voxel column. Formats that cannot store the exact values return an error.`,
    inputSchema: z.strictObject({
      projectPath: pathSchema,
      outputPath: z.string().min(1).describe('Path to a new .png or .pgm file.'),
      format: z.enum([...COLOR_MAP_FORMATS, ...HEIGHT_MAP_FORMATS]),
    }),
    annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async ({ projectPath, outputPath, format }) => {
    const { extension } = IMAGE_FORMATS[format];
    if (!access.hasExtension(outputPath, extension)) throw new Error(`Use a .${extension} output path.`);
    const bytes = await access.image(await access.snapshot(projectPath), format);
    const path = await access.write(outputPath, bytes);
    return {
      content: [{ type: 'text', text: `Exported ${path}` }],
      structuredContent: { outputPath: path, bytesWritten: bytes.byteLength },
    };
  });
  return server;
}
