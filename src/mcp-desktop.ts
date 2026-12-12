import { invoke } from '@tauri-apps/api/core';
import { createMcpHandler } from '@modelcontextprotocol/server';
import * as z from 'zod/v4';
import { isColor, MAX_COORDINATE, MAX_LAYER, paletteEntries, readProject, writeProject, type Color, type Project } from './core/model.ts';
import { createExportServer, type ProjectSnapshot } from './mcp-exports.ts';
import type { PrintReply, PrintRequest } from './workers/print.worker.ts';

const coordinate = z.number().int().min(-MAX_COORDINATE).max(MAX_COORDINATE);
const point = z.strictObject({
  x: coordinate,
  y: coordinate,
  z: z.number().int().min(0).max(MAX_LAYER - 1),
});
const color = z.string().refine(isColor).transform(value => value.toLowerCase() as Color);
const stroke = z.strictObject({
  tool: z.enum(['deposit', 'paint', 'erase', 'crush', 'fill']),
  color: color.optional().describe('Hex RGB color. Defaults to the primary color in the editor.'),
  points: z.array(point).min(1).max(8192),
});
const path = z.string().min(1).describe('Absolute local file path.');

export type DrawingStroke = z.infer<typeof stroke>;
export type DesktopRequest = { id: string; headers: [string, string][]; body: string };
export type DesktopReply = { status: number; headers: [string, string][]; body: string };
export type PrintJob = Exclude<PrintRequest, { kind: 'preview' }>;
export type PrintResult = Exclude<PrintReply, { kind: 'preview' }>;
export type Editor = {
  snapshot: () => ProjectSnapshot & { documentKey: string };
  markSaved: (documentKey: string) => void;
  load: (project: Project, replaceUnsaved: boolean) => void;
  draw: (stroke: DrawingStroke) => number;
  print: (job: (ticket: number) => PrintJob, signal: AbortSignal) => Promise<PrintResult>;
};

function result<T extends Record<string, unknown>>(value: T) {
  return { content: [{ type: 'text' as const, text: JSON.stringify(value) }], structuredContent: value };
}

export async function handleDesktopMcp(request: DesktopRequest, endpoint: string, editor: Editor): Promise<DesktopReply> {
  const signal = AbortSignal.timeout(115_000);

  async function snapshot(projectPath?: string): Promise<ProjectSnapshot> {
    if (!projectPath) return editor.snapshot();
    const text = await invoke<string>('mcp_read_project', { id: request.id, path: projectPath })
      .catch(error => { throw new Error(String(error)); });
    return { project: readProject(text) };
  }

  async function write(outputPath: string, bytes: Uint8Array<ArrayBuffer>) {
    signal.throwIfAborted();
    await invoke('mcp_write_file', bytes, {
      headers: { 'x-edigraph-request': request.id, 'x-edigraph-path': encodeURIComponent(outputPath) },
    }).catch(error => { throw new Error(String(error)); });
    return outputPath;
  }

  function printSnapshot({ project, key }: ProjectSnapshot) {
    return { key: key ?? 'mcp:' + request.id, cells: project.cells, profile: project.profile, features: project.features ?? [] };
  }

  const handler = createMcpHandler(() => {
    const server = createExportServer({
      currentProject: true, snapshot, write,
      hasExtension: (path, extension) => path.toLowerCase().endsWith(`.${extension}`),
      async model(source, options) {
        const { project } = source;
        const reply = await editor.print(ticket => ({
          kind: 'export', ...printSnapshot(source), options, ticket, title: project.name,
          palette: paletteEntries(project.palette, project.paletteNames),
        }), signal);
        if (reply.kind !== 'export' || !reply.bytes || reply.triangleCount === undefined) throw new Error('Model export failed.');
        return { bytes: reply.bytes, triangleCount: reply.triangleCount };
      },
      async image({ project }, format) {
        const reply = await editor.print(ticket => ({
          kind: 'image-export', format, ticket, cells: project.cells, palette: paletteEntries(project.palette, project.paletteNames),
        }), signal);
        if (reply.kind !== 'export' || !reply.bytes) throw new Error('Image export failed.');
        return reply.bytes;
      },
    });

    server.registerTool('get_project', {
      title: 'Get open project',
      description: 'Read the open document, including its palette, millimeter print profile, and attachments. Request cells to inspect voxel columns.',
      inputSchema: z.strictObject({ includeCells: z.boolean().optional() }),
      annotations: { readOnlyHint: true, openWorldHint: false },
    }, ({ includeCells }) => {
      const { project: { cells, ...project } } = editor.snapshot();
      return result({ ...project, columnCount: cells.length, ...(includeCells && { cells }) });
    });

    server.registerTool('load_project', {
      title: 'Load project',
      description: 'Open a saved Edigraph project in the desktop editor.',
      inputSchema: z.strictObject({ projectPath: path, replaceUnsaved: z.boolean().optional() }),
      annotations: { destructiveHint: true, openWorldHint: false },
    }, async ({ projectPath, replaceUnsaved = false }) => {
      const { project } = await snapshot(projectPath);
      signal.throwIfAborted();
      editor.load(project, replaceUnsaved);
      return result({ name: project.name, columnCount: project.cells.length });
    });

    server.registerTool('save_project', {
      title: 'Save open project',
      description: 'Save the open document to a new .edigraph file.',
      inputSchema: z.strictObject({ outputPath: path }),
      annotations: { destructiveHint: false, idempotentHint: false, openWorldHint: false },
    }, async ({ outputPath }) => {
      if (!outputPath.toLowerCase().endsWith('.edigraph')) throw new Error('Use an .edigraph output path.');
      const { project, documentKey } = editor.snapshot();
      const bytes = writeProject(project);
      await write(outputPath, bytes);
      editor.markSaved(documentKey);
      return result({ outputPath, bytesWritten: bytes.byteLength });
    });

    server.registerTool('draw_stroke', {
      title: 'Draw a stroke',
      description: 'Apply a drawing tool to explicit voxel coordinates in the open project as one undo step. Coordinates are zero-based in Z and signed in X and Y. Deposit extends columns through the specified layer.',
      inputSchema: stroke,
      annotations: { destructiveHint: true, idempotentHint: false, openWorldHint: false },
    }, input => result({ changedChunks: editor.draw(input) }));

    server.registerTool('get_print_preview', {
      title: 'Get print preview dimensions',
      description: 'Validate the open project using the finished print preview mesh and return its bounds in millimeters and triangle count.',
      inputSchema: z.strictObject({}),
      annotations: { readOnlyHint: true, openWorldHint: false },
    }, async () => {
      const current = editor.snapshot();
      if (!current.project.cells.length) throw new Error('The project has no voxels to preview.');
      const reply = await editor.print(ticket => ({ kind: 'preview-info', ...printSnapshot(current), ticket }), signal);
      if (reply.kind !== 'preview-info' || !reply.info) throw new Error('Print preview failed.');
      return result({ ...reply.info, units: 'mm' });
    });

    return server;
  });

  try {
    const response = await handler.fetch(new Request(endpoint, { method: 'POST', headers: request.headers, body: request.body, signal }));
    return { status: response.status, headers: Array.from(response.headers.entries()), body: await response.text() };
  } finally {
    await handler.close();
  }
}
