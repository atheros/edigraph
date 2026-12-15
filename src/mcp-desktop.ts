import { invoke } from '@tauri-apps/api/core';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { paletteEntries, readProject } from './core/model.ts';
import type { ProjectEditor, ProjectSnapshot } from './mcp-project.ts';
import { createEdigraphServer } from './mcp-server.ts';
import type { PrintReply, PrintRequest } from './workers/print.worker.ts';

export type DesktopRequest = { id: string; headers: [string, string][]; body: string };
export type DesktopReply = { status: number; headers: [string, string][]; body: string };
export type PrintJob = Exclude<PrintRequest, { kind: 'preview' }>;
export type PrintResult = Exclude<PrintReply, { kind: 'preview' }>;
export type Editor = ProjectEditor & {
  print: (job: (ticket: number) => PrintJob, signal: AbortSignal) => Promise<PrintResult>;
};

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

  const handler = createMcpHandler(() => createEdigraphServer({
    editor: {
      ...editor,
      load(project, replaceUnsaved) {
        signal.throwIfAborted();
        return editor.load(project, replaceUnsaved);
      },
      edit(operation) {
        signal.throwIfAborted();
        return editor.edit(operation);
      },
    },
    snapshot, write,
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
    async preview(source, includeMesh) {
      const reply = await editor.print(ticket => ({
        kind: 'preview-info', ...printSnapshot(source), includeMesh, ticket,
      }), signal);
      if (reply.kind !== 'preview-info' || !reply.info) throw new Error('Print preview failed.');
      return reply.info;
    },
  }));

  try {
    const response = await handler.fetch(new Request(endpoint, { method: 'POST', headers: request.headers, body: request.body, signal }));
    return { status: response.status, headers: Array.from(response.headers.entries()), body: await response.text() };
  } finally {
    await handler.close();
  }
}
