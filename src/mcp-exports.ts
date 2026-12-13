import type { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { COLOR_DEPTH_LAYERS } from './core/color-depth.ts';
import type { ProjectSnapshot } from './mcp-project.ts';
import {
  DEFAULT_THREE_MF_PROFILE, listExportFeatures, THREE_MF_PROFILES, type ExportOptions,
} from './exporters/export.ts';
import { COLOR_MAP_FORMATS, HEIGHT_MAP_FORMATS, IMAGE_FORMATS, JPEG_MAP_FORMATS, type DesktopImageFormat } from './exporters/image.ts';
import { STL_UNITS } from './exporters/stl.ts';

export const projectPath = z.string().min(1).describe('Path to a saved Edigraph project.');
export const sourcePath = projectPath.optional().describe('Path to a saved project. Omit to use the open document.');
const selection = z.strictObject({
  base: z.boolean().optional().describe('Include the base if the print profile enables it.'),
  voxels: z.boolean().optional().describe('Include the voxel relief.'),
  magnetIds: z.array(z.string()).optional().describe('Magnet hole IDs from list_export_features. Pass [] to omit all magnet holes.'),
  loopIds: z.array(z.string()).optional().describe('Keychain loop IDs from list_export_features. Pass [] to omit all loops.'),
});

type ModelExport = { bytes: Uint8Array<ArrayBuffer>; triangleCount: number };
export type ExportAccess = {
  snapshot: (path?: string) => Promise<ProjectSnapshot>;
  hasExtension: (path: string, extension: string) => boolean;
  write: (path: string, bytes: Uint8Array<ArrayBuffer>) => Promise<string>;
  model: (snapshot: ProjectSnapshot, options: ExportOptions) => Promise<ModelExport>;
  image: (snapshot: ProjectSnapshot, format: DesktopImageFormat) => Promise<Uint8Array<ArrayBuffer>>;
};

export function registerExportTools(server: McpServer, access: ExportAccess) {
  server.registerTool('list_export_features', {
    title: 'List export features',
    description: 'List the base, voxels, and individual magnet holes and keychain loops available for export.',
    inputSchema: z.strictObject({ projectPath: sourcePath }),
    annotations: { readOnlyHint: true, openWorldHint: false },
  }, async ({ projectPath }) => {
    const { project } = await access.snapshot(projectPath);
    const features = listExportFeatures(Boolean(project.cells.length), project.profile, project.features ?? []);
    return { content: [{ type: 'text', text: JSON.stringify(features) }], structuredContent: features };
  });

  server.registerTool('export_model', {
    title: 'Export model',
    description: 'Export the open document or a saved project to 3MF or binary STL. All available features are included by default. Magnet holes and keychain loops require the base.',
    inputSchema: z.strictObject({
      projectPath: sourcePath,
      outputPath: z.string().min(1).describe('Path to a new .3mf or .stl file.'),
      format: z.enum(['3mf', 'stl']),
      profile: z.enum(THREE_MF_PROFILES).optional().describe(`3MF only. Defaults to ${DEFAULT_THREE_MF_PROFILE}.`),
      colorDepthLayers: z.literal(COLOR_DEPTH_LAYERS).optional()
        .describe('Target thickness for one-layer top colors, measured in project voxel layers. Requires a 3MF material-parts profile and voxels.'),
      units: z.enum(STL_UNITS).optional().describe('Binary STL only. Defaults to mm.'),
      features: selection.optional(),
    }),
    annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async ({ projectPath, outputPath, format, profile, colorDepthLayers, units, features }) => {
    if (format === '3mf' && units) throw new Error('Units are only configurable for binary STL.');
    if (format === 'stl' && profile) throw new Error('Profiles are only configurable for 3MF.');
    if (format === 'stl' && colorDepthLayers !== undefined) throw new Error('Thin color depth requires 3MF.');
    if (!access.hasExtension(outputPath, format)) throw new Error(`Use a .${format} output path.`);
    const options: ExportOptions = format === 'stl' ? { format, units, features } : { format, profile, colorDepthLayers, features };
    const { bytes, triangleCount } = await access.model(await access.snapshot(projectPath), options);
    const path = await access.write(outputPath, bytes);
    return {
      content: [{ type: 'text', text: `Exported ${path}` }],
      structuredContent: { outputPath: path, bytesWritten: bytes.byteLength, triangleCount },
    };
  });

  server.registerTool('export_image', {
    title: 'Export image map',
    description: 'Export a top-down color or height map of the open document or a saved project. Each pixel represents one voxel column. JPEG is lossy and scales height maps to grayscale.',
    inputSchema: z.strictObject({
      projectPath: sourcePath,
      outputPath: z.string().min(1).describe('Path to a new .png, .pgm, or .jpg file.'),
      format: z.enum([...COLOR_MAP_FORMATS, ...HEIGHT_MAP_FORMATS, ...JPEG_MAP_FORMATS]),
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
}
