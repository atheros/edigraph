import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { buildPrintMesh, type PrintMesh } from '../core/print.ts';
import type { Cell, PaletteEntry, Profile } from '../core/model.ts';
import type { PrintFeature } from '../core/features.ts';
import { write3mf } from '../exporters/3mf.ts';
import { write3mfParts } from '../exporters/3mf-parts.ts';
import { write3mfOrca } from '../exporters/3mf-orca.ts';
import { writeStl } from '../exporters/stl.ts';
import type { ModelFormat } from '../exporters/types.ts';

type Snapshot = { key: string; cells: Cell[]; profile: Profile; features: PrintFeature[] };
export type PrintRequest =
  | ({ kind: 'preview' } & Snapshot)
  | ({ kind: 'export'; format: ModelFormat; title: string; ticket: number; palette: readonly PaletteEntry[] } & Snapshot);
export type PrintReply =
  | { kind: 'preview'; key: string; mesh?: PrintMesh; error?: string }
  | { kind: 'export'; ticket: number; bytes?: Uint8Array<ArrayBuffer>; error?: string };

let cached: { key: string; mesh: Promise<PrintMesh> } | undefined;

self.onmessage = async ({ data }: MessageEvent<PrintRequest>) => {
  try {
    if (data.kind === 'export' && (data.format === '3mf-parts' || data.format === '3mf-orca')) {
      const mesh = await buildPrintMesh(data.cells, data.profile, wasmUrl, true, data.features);
      const write = data.format === '3mf-orca' ? write3mfOrca : write3mfParts;
      const bytes = write(mesh, data.title, data.palette);
      self.postMessage({ kind: 'export', ticket: data.ticket, bytes } satisfies PrintReply, { transfer: [bytes.buffer] });
      return;
    }
    if (cached?.key !== data.key) {
      const mesh = buildPrintMesh(data.cells, data.profile, wasmUrl, false, data.features);
      cached = { key: data.key, mesh };
      void mesh.catch(() => { if (cached?.mesh === mesh) cached = undefined; });
    }
    const mesh = await cached.mesh;
    if (data.kind === 'preview') {
      const copy = { ...mesh, positions: mesh.positions.slice(), indices: mesh.indices.slice(), colors: mesh.colors.slice() };
      self.postMessage({ kind: 'preview', key: data.key, mesh: copy } satisfies PrintReply,
        { transfer: [copy.positions.buffer, copy.indices.buffer, copy.colors.buffer] });
    } else {
      const bytes = data.format === 'stl' ? writeStl(mesh) : write3mf(mesh, data.title);
      self.postMessage({ kind: 'export', ticket: data.ticket, bytes } satisfies PrintReply, { transfer: [bytes.buffer] });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'The print mesh could not be built.';
    const reply: PrintReply = data.kind === 'preview'
      ? { kind: 'preview', key: data.key, error: message }
      : { kind: 'export', ticket: data.ticket, error: message };
    self.postMessage(reply);
  }
};
