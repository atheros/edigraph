import { McpServer } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import packageInfo from '../package.json' with { type: 'json' };
import { blankProject } from './core/example-projects.ts';
import { centerFeature, readFeatures } from './core/features.ts';
import { cellKey, height, isColor, MAX_COORDINATE, MAX_LAYER, readProfile, writeProject, type Color } from './core/model.ts';
import type { printPreviewInfo } from './core/print.ts';
import { selectVoxels, offsetSelection } from './core/selection.ts';
import { projectPath, registerExportTools, sourcePath, type ExportAccess } from './mcp-exports.ts';
import type { ProjectEditor, ProjectSnapshot } from './mcp-project.ts';

const coordinate = z.number().int().min(-MAX_COORDINATE).max(MAX_COORDINATE);
const layer = z.number().int().min(0).max(MAX_LAYER - 1);
const gridPoint = z.strictObject({ x: coordinate, y: coordinate });
const point = gridPoint.extend({ z: layer });
const color = z.string().refine(isColor, 'Use an RGB hex color such as #AABBCC.').transform(value => value.toLowerCase() as Color);
const stroke = z.strictObject({
  tool: z.enum(['deposit', 'paint', 'erase', 'crush', 'fill']),
  color: color.optional().describe('Hex RGB color. Defaults to the primary color in the editor or the first swatch in stdio.'),
  points: z.array(point).min(1).max(8192),
});
const distance = z.number().min(0).max(10000);
const size = distance.min(0.01);
const magnet = z.strictObject({ kind: z.literal('magnet'), depth: size });
const keychain = z.strictObject({
  kind: z.literal('keychain'), diameter: size, frame: size, rotation: z.number().min(0).max(360).optional(),
});
const roundMagnet = magnet.extend({ shape: z.literal('round'), diameter: size });
const rectangleMagnet = magnet.extend({ shape: z.literal('rectangle'), width: size, length: size });
const roundLoop = keychain.extend({ shape: z.literal('round').optional(), cutThrough: z.enum(['none', 'base', 'all']).optional() });
const slotLoop = keychain.extend({ shape: z.literal('slot'), length: size });
const profilePatch = z.strictObject({
  name: z.string(), pitch: distance, layer: distance, baseEnabled: z.boolean(), baseThickness: distance,
  baseOffset: distance, baseColor: color, baseOuter: distance, baseInner: distance, reliefOuter: distance,
  reliefInner: distance, colorMode: z.enum(['indexed', 'rgb']),
  magnetDefaults: z.union([roundMagnet, rectangleMagnet]),
  keychainDefaults: z.union([roundLoop, slotLoop]),
}).partial();
const swatch = z.strictObject({ color, name: z.string().trim().min(1) });
const featureId = z.string().min(1);
const anchor = { x: z.number(), y: z.number() };
const printFeature = z.union([
  roundMagnet.extend(anchor), rectangleMagnet.extend(anchor), roundLoop.extend(anchor), slotLoop.extend(anchor),
]);
const empty = z.strictObject({});
const run = z.strictObject({ color, count: z.number().int().min(1).max(MAX_LAYER) });
const spans = z.array(point.extend({ runs: z.array(run).min(1) })).min(1)
  .refine(items => {
    const columns = new Set<string>();
    for (const { x, y, z, runs } of items) {
      const key = cellKey(x, y);
      if (columns.has(key) || z + height(runs) > MAX_LAYER) return false;
      columns.add(key);
    }
    return true;
  }, 'Select at most one span per column within the supported layer range.');
const offset = z.strictObject({
  x: z.number().int().min(-2 * MAX_COORDINATE).max(2 * MAX_COORDINATE),
  y: z.number().int().min(-2 * MAX_COORDINATE).max(2 * MAX_COORDINATE),
  z: z.number().int().min(-MAX_LAYER).max(MAX_LAYER),
});
const readOnly = { readOnlyHint: true, openWorldHint: false };
const mutation = { destructiveHint: true, idempotentHint: false, openWorldHint: false };

type Access = ExportAccess & {
  editor: ProjectEditor;
  preview: (snapshot: ProjectSnapshot, includeMesh: boolean) => Promise<ReturnType<typeof printPreviewInfo>>;
};

function result<T extends Record<string, unknown>>(value: T, summary = JSON.stringify(value)) {
  return { content: [{ type: 'text' as const, text: summary }], structuredContent: value };
}

export function createEdigraphServer(access: Access) {
  const { editor } = access;
  const server = new McpServer({ name: packageInfo.name, version: packageInfo.version });
  registerExportTools(server, access);

  server.registerTool('get_project', {
    description: 'Read the open document, palette, millimeter print profile, attachments, and undo/redo availability. Request cells to inspect voxel columns.',
    inputSchema: z.strictObject({ includeCells: z.boolean().optional() }),
    annotations: readOnly,
  }, ({ includeCells }) => {
    const { project: { cells, ...project }, dirty } = editor.snapshot();
    const { canUndo, canRedo } = editor.inspect();
    return result({ ...project, columnCount: cells.length, dirty, canUndo, canRedo, ...(includeCells && { cells }) });
  });

  server.registerTool('new_project', {
    description: 'Open a blank document. Save any changes first or set replaceUnsaved to true.',
    inputSchema: z.strictObject({ name: z.string().optional(), replaceUnsaved: z.boolean().optional() }),
    annotations: mutation,
  }, async ({ name, replaceUnsaved = false }) => {
    const project = blankProject();
    if (name !== undefined) project.name = name;
    await editor.load(project, replaceUnsaved);
    return result({ name: project.name, columnCount: 0 });
  });

  server.registerTool('load_project', {
    description: 'Open a saved Edigraph project. Save any changes first or set replaceUnsaved to true.',
    inputSchema: z.strictObject({ projectPath, replaceUnsaved: z.boolean().optional() }),
    annotations: mutation,
  }, async ({ projectPath, replaceUnsaved = false }) => {
    const { project } = await access.snapshot(projectPath);
    await editor.load(project, replaceUnsaved);
    return result({ name: project.name, columnCount: project.cells.length });
  });

  server.registerTool('save_project', {
    description: 'Save the open document to a new .edigraph file.',
    inputSchema: z.strictObject({ outputPath: z.string().min(1) }),
    annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: false },
  }, async ({ outputPath }) => {
    if (!access.hasExtension(outputPath, 'edigraph')) throw new Error('Use an .edigraph output path.');
    const { project, documentKey } = editor.snapshot();
    const bytes = writeProject(project);
    const path = await access.write(outputPath, bytes);
    await editor.markSaved(documentKey);
    return result({ outputPath: path, bytesWritten: bytes.byteLength });
  });

  server.registerTool('update_project', {
    description: 'Change the project name or update selected print profile fields. Physical dimensions are in millimeters.',
    inputSchema: z.strictObject({ name: z.string().optional(), profile: profilePatch.optional() }),
    annotations: mutation,
  }, ({ name, profile: patch }) => editor.edit(context => {
    const profile = patch ? readProfile({ ...context.profile, ...patch }) : context.profile;
    if (context.profile.colorMode !== 'indexed' && profile.colorMode === 'indexed') {
      context.model.includePaletteColors(context.model.cells().flatMap(cell => cell.runs.map(run => run.color)));
    }
    if (name !== undefined) context.setName(name);
    if (patch && JSON.stringify(profile) !== JSON.stringify(context.profile)) context.setProfile(profile);
    return result({ ...(name !== undefined && { name }), profile });
  }));

  server.registerTool('draw_stroke', {
    title: 'Draw a stroke',
    description: 'Apply a drawing tool to explicit voxel coordinates as one undo step. Coordinates are zero-based in Z and signed in X and Y. Deposit extends columns through the specified layer.',
    inputSchema: stroke,
    annotations: mutation,
  }, ({ tool, points, color }) => editor.edit(context => {
    const { model, profile, primaryColor } = context;
    const paint = color ?? primaryColor;
    if (profile.colorMode === 'indexed' && tool !== 'erase' && tool !== 'crush'
      && !model.palette.some(entry => entry.color === paint)) {
      throw new Error('Use a color from the project palette in indexed mode.');
    }
    const changed = new Set<string>();
    model.begin();
    for (const target of points) model.apply(tool, target, paint).forEach(chunk => changed.add(chunk));
    model.finish();
    context.voxelsChanged(changed);
    return result({ changedChunks: changed.size });
  }));

  server.registerTool('pick_color', {
    description: 'Read the color at a voxel coordinate.',
    inputSchema: point,
    annotations: readOnly,
  }, target => result({ color: editor.inspect().pick(target) ?? null }));

  for (const action of ['undo', 'redo'] as const) {
    server.registerTool(action, {
      description: `${action === 'undo' ? 'Undo' : 'Redo'} one edit in the open document history.`,
      inputSchema: empty,
      annotations: mutation,
    }, () => editor.edit(context => {
      const { model, paletteChanged } = context;
      const revision = model.revision;
      const chunks = model[action](paletteChanged);
      context.voxelsChanged(chunks);
      return result({ changed: model.revision !== revision, changedChunks: chunks.size, canUndo: model.canUndo, canRedo: model.canRedo });
    }));
  }

  server.registerTool('edit_palette', {
    description: 'Add, rename, recolor, or remove a swatch. Recoloring and removal affect voxels that use the swatch.',
    inputSchema: z.discriminatedUnion('action', [
      z.strictObject({ action: z.literal('add'), swatch }),
      z.strictObject({ action: z.literal('update'), color, swatch }),
      z.strictObject({ action: z.literal('remove'), color }),
    ]),
    annotations: mutation,
  }, input => editor.edit(context => {
    const { model } = context;
    const revision = model.revision;
    if (input.action === 'add') model.addPaletteColor(input.swatch);
    else {
      const edited = model.editPaletteColor(input.color, input.action === 'update' ? input.swatch : undefined, context.profile.baseColor);
      if (edited) {
        context.paletteChanged(edited.change, 'after');
        context.voxelsChanged(edited.chunks);
      }
    }
    return result({ changed: model.revision !== revision, palette: model.palette });
  }));

  server.registerTool('select_voxels', {
    description: 'Copy voxel spans from a box or lasso. Use those spans with edit_selection to cut, move, or paste.',
    inputSchema: z.strictObject({
      tool: z.enum(['box-select', 'lasso-select']), points: z.array(gridPoint).min(1).max(8192),
      z: layer, layers: z.number().int().min(1).max(MAX_LAYER).optional(), allLayers: z.boolean().optional(),
    }),
    annotations: readOnly,
  }, ({ layers = 1, allLayers = false, ...shape }) =>
    result({ spans: selectVoxels(editor.inspect(), shape, { layers, all: allLayers }) }));

  server.registerTool('edit_selection', {
    description: 'Cut, move, or paste spans from select_voxels. Offsets are measured in voxels. Moving includes lifting or lowering in Z.',
    inputSchema: z.discriminatedUnion('action', [
      z.strictObject({ action: z.literal('cut'), spans }),
      z.strictObject({ action: z.literal('move'), spans, offset }),
      z.strictObject({ action: z.literal('paste'), spans, offset }),
    ]),
    annotations: mutation,
  }, input => editor.edit(context => {
    const { model } = context;
    const offset = input.action === 'cut' ? undefined : input.offset;
    const changed = model.editSelection(input.spans, { remove: input.action !== 'paste', offset });
    if (!changed) throw new Error('The selection no longer matches the source or does not fit at this position.');
    if (input.action === 'paste' && context.profile.colorMode === 'indexed') {
      model.includePaletteColors(input.spans.flatMap(span => span.runs.map(run => run.color)));
    }
    context.voxelsChanged(changed, offset && offsetSelection(input.spans, offset));
    return result({ changedChunks: changed.size });
  }));

  server.registerTool('set_print_feature', {
    description: 'Add a magnet pocket or keychain loop, or replace its settings and position using its existing ID. Positions and dimensions are in millimeters, rotation is in degrees.',
    inputSchema: z.strictObject({ id: featureId.optional(), feature: printFeature }),
    annotations: mutation,
  }, ({ id, feature: input }) => editor.edit(({ model, profile }) => {
    if (id !== undefined && !model.features().some(feature => feature.id === id)) throw new Error('Print feature not found.');
    if (id === undefined && (!profile.baseEnabled || !model.bounds())) throw new Error('Draw a voxel and enable the base before adding a print feature.');
    const [feature] = readFeatures([{ ...input, id: id ?? crypto.randomUUID() }]);
    return result({ changed: model.editFeature(feature.id, feature), feature });
  }));

  server.registerTool('center_print_feature', {
    description: 'Center a print feature on the voxel bounds along X or Y. Magnets can be centered along both axes at once.',
    inputSchema: z.strictObject({ id: featureId, axis: z.enum(['x', 'y', 'both']) }),
    annotations: mutation,
  }, ({ id, axis }) => editor.edit(({ model, profile }) => {
    const feature = model.features().find(feature => feature.id === id);
    const bounds = model.bounds();
    if (!feature) throw new Error('Print feature not found.');
    if (!bounds) throw new Error('Draw a voxel before centering a print feature.');
    const centered = centerFeature(feature, bounds, profile.pitch, axis);
    return result({ changed: model.editFeature(id, centered), feature: centered });
  }));

  server.registerTool('remove_print_feature', {
    description: 'Remove a magnet pocket or keychain loop by ID.',
    inputSchema: z.strictObject({ id: featureId }),
    annotations: mutation,
  }, ({ id }) => editor.edit(({ model }) => result({ changed: model.editFeature(id) })));

  server.registerTool('get_print_preview', {
    description: 'Build the validated print preview, with bounds in millimeters and triangle count. Set includeMesh to return positions, triangle indices, and packed RGB colors per triangle for rendering.',
    inputSchema: z.strictObject({ projectPath: sourcePath, includeMesh: z.boolean().optional() }),
    annotations: readOnly,
  }, async ({ projectPath, includeMesh = false }) => {
    const source = await access.snapshot(projectPath);
    if (!source.project.cells.length) throw new Error('The project has no voxels to preview.');
    const { mesh, ...info } = await access.preview(source, includeMesh);
    const summary = { ...info, units: 'mm' };
    return result({ ...summary, ...(mesh && { mesh }) }, JSON.stringify(summary));
  });

  return server;
}
