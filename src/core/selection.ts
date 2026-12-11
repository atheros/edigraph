import { CHUNK_SIZE, sliceColumn, type Point, type SelectionTool, type Tool, type VoxelModel, type VoxelSpan } from './model.ts';

export type GridPoint = Pick<Point, 'x' | 'y'>;
export type SelectionDepth = { all: boolean; layers: number };
export type SelectionShape = { tool: SelectionTool; points: readonly GridPoint[]; z: number };
export type SelectionOverlay = {
  spans: readonly VoxelSpan[];
  offset: Point;
  floating: boolean;
  shape?: SelectionShape;
};

export function isSelectionTool(tool: Tool): tool is SelectionTool {
  return tool === 'box-select' || tool === 'lasso-select';
}

function contains(points: readonly GridPoint[], x: number, y: number) {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[j];
    const b = points[i];
    const dx = b.x - a.x;
    const dy = b.y - a.y;
    const length = dx * dx + dy * dy;
    const t = length ? Math.max(0, Math.min(1, ((x - a.x) * dx + (y - a.y) * dy) / length)) : 0;
    // Include the traced cells, including a click or an unclosed straight stroke.
    if (Math.hypot(x - a.x - t * dx, y - a.y - t * dy) <= 0.5) return true;
    if ((a.y > y) !== (b.y > y) && x < a.x + dx * (y - a.y) / dy) inside = !inside;
  }
  return inside;
}

export function selectVoxels(model: VoxelModel, { tool, points, z }: SelectionShape, depth: SelectionDepth): VoxelSpan[] {
  if (!points.length) return [];
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const { x, y } of points) {
    minX = Math.min(x, minX);
    minY = Math.min(y, minY);
    maxX = Math.max(x, maxX);
    maxY = Math.max(y, maxY);
  }
  const start = depth.all ? 0 : Math.max(0, z - depth.layers + 1);
  const end = depth.all ? Infinity : z + 1;
  const selected: VoxelSpan[] = [];
  for (const key of model.chunkKeys) {
    const [x, y] = key.split(',').map(value => Number(value) * CHUNK_SIZE);
    if (x + CHUNK_SIZE <= minX || x > maxX || y + CHUNK_SIZE <= minY || y > maxY) continue;
    for (const cell of model.chunk(key)) {
      if (cell.x < minX || cell.x > maxX || cell.y < minY || cell.y > maxY) continue;
      if (tool === 'lasso-select' && !contains(points, cell.x, cell.y)) continue;
      const runs = sliceColumn(cell.runs, start, end);
      if (runs.length) selected.push({ x: cell.x, y: cell.y, z: start, runs });
    }
  }
  return selected;
}

export function offsetSelection(spans: readonly VoxelSpan[], { x, y, z }: Point): VoxelSpan[] {
  return spans.map(span => ({ x: span.x + x, y: span.y + y, z: span.z + z, runs: span.runs }));
}
