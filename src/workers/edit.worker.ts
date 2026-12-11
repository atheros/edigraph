import { buildEditMesh, type DisplayMesh } from '../core/edit-mesh.ts';
import { cellKey, CHUNK_SIZE, chunkKey, type Cell } from '../core/model.ts';

export type EditRequest = {
  generation: number;
  reset: boolean;
  chunks: [string, Cell[]][];
  pitch: number;
  layer: number;
  limit: number | null;
};
export type EditReply = {
  generation: number;
  reset: boolean;
  full: [string, DisplayMesh][];
  sliced: [string, DisplayMesh][];
};

const chunks = new Map<string, Map<string, Cell>>();
let previousPitch = 0;
let previousLayer = 0;
let previousLimit: number | null = null;
const get = (x: number, y: number) => chunks.get(chunkKey(x, y))?.get(cellKey(x, y))?.runs;

self.onmessage = ({ data }: MessageEvent<EditRequest>) => {
  if (data.reset) chunks.clear();
  const dirty = new Set<string>();
  for (const [key, cells] of data.chunks) {
    if (cells.length) chunks.set(key, new Map(cells.map(cell => [cellKey(cell.x, cell.y), cell])));
    else chunks.delete(key);
    const [x, y] = key.split(',').map(Number);
    for (const [dx, dy] of [[0, 0], [-1, 0], [1, 0], [0, -1], [0, 1]]) dirty.add(cellKey(x + dx, y + dy));
  }
  const metricsChanged = data.pitch !== previousPitch || data.layer !== previousLayer;
  const layerChanged = data.limit !== previousLimit;
  const changed = metricsChanged ? new Set([...chunks.keys(), ...dirty]) : dirty;
  const full: EditReply['full'] = [];
  const sliced: EditReply['sliced'] = [];
  const transfer: Transferable[] = [];
  function build(key: string, limit: number | undefined, target: EditReply['full']) {
    const [x, y] = key.split(',').map(Number);
    const mesh = buildEditMesh([...(chunks.get(key)?.values() ?? [])], get, data.pitch, data.layer, limit, [x * CHUNK_SIZE, y * CHUNK_SIZE]);
    target.push([key, mesh]);
    transfer.push(mesh.positions.buffer, mesh.colors.buffer);
  }
  for (const key of changed) build(key, undefined, full);
  if (data.limit !== null) {
    const sliceKeys = layerChanged ? new Set([...chunks.keys(), ...changed]) : changed;
    for (const key of sliceKeys) build(key, data.limit, sliced);
  }
  previousLimit = data.limit;
  previousPitch = data.pitch;
  previousLayer = data.layer;
  self.postMessage({ generation: data.generation, reset: data.reset, full, sliced } satisfies EditReply, { transfer });
};
