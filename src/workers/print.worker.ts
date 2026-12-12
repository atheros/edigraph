import wasmUrl from 'manifold-3d/manifold.wasm?url';
import { buildPrintMesh, type PrintMesh } from '../core/print.ts';
import type { Cell, PaletteEntry, Profile } from '../core/model.ts';
import type { PrintFeature } from '../core/features.ts';
import { encodeExport, prepareExport, type ExportOptions } from '../exporters/export.ts';
import { encodeImageMap, type ImageFormat } from '../exporters/image.ts';

type Snapshot = { key: string; cells: Cell[]; profile: Profile; features: PrintFeature[] };
export type PrintRequest =
  | ({ kind: 'preview' } & Snapshot)
  | { kind: 'image-export'; format: ImageFormat; cells: Cell[]; ticket: number; palette: readonly PaletteEntry[] }
  | ({ kind: 'export'; options: ExportOptions; title: string; ticket: number; palette: readonly PaletteEntry[] } & Snapshot);
export type PrintReply =
  | { kind: 'preview'; key: string; mesh?: PrintMesh; error?: string }
  | { kind: 'export'; ticket: number; bytes?: Uint8Array<ArrayBuffer>; error?: string };

let cached: { key: string; mesh: Promise<PrintMesh> } | undefined;

function previewMesh({ key, cells, profile, features }: Snapshot) {
  if (cached?.key !== key) {
    const mesh = buildPrintMesh(cells, profile, wasmUrl, false, features);
    cached = { key, mesh };
    void mesh.catch(() => { if (cached?.mesh === mesh) cached = undefined; });
  }
  return cached.mesh;
}

self.onmessage = async ({ data }: MessageEvent<PrintRequest>) => {
  try {
    if (data.kind === 'preview') {
      const mesh = await previewMesh(data);
      const copy = { ...mesh, positions: mesh.positions.slice(), indices: mesh.indices.slice(), colors: mesh.colors.slice() };
      self.postMessage({ kind: 'preview', key: data.key, mesh: copy } satisfies PrintReply,
        { transfer: [copy.positions.buffer, copy.indices.buffer, copy.colors.buffer] });
    } else if (data.kind === 'image-export') {
      const bytes = encodeImageMap(data.cells, data.format, data.palette.map(entry => entry.color));
      self.postMessage({ kind: 'export', ticket: data.ticket, bytes } satisfies PrintReply, { transfer: [bytes.buffer] });
    } else {
      const selection = prepareExport(Boolean(data.cells.length), data.profile, data.features, data.options);
      const mesh = await (selection.matchesPreview ? previewMesh(data)
        : buildPrintMesh(data.cells, selection.profile, wasmUrl, selection.includeParts, selection.features, selection.voxels));
      const bytes = encodeExport(mesh, data.title, data.palette, data.options);
      self.postMessage({ kind: 'export', ticket: data.ticket, bytes } satisfies PrintReply, { transfer: [bytes.buffer] });
    }
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not complete the request.';
    const reply: PrintReply = data.kind === 'preview'
      ? { kind: 'preview', key: data.key, error: message }
      : { kind: 'export', ticket: data.ticket, error: message };
    self.postMessage(reply);
  }
};
