import { colorAt, height, type Cell, type Column } from './model.ts';

export type DisplayMesh = { positions: Float32Array; colors: Uint32Array; origin: [number, number] };
type Vertex = [number, number, number];

export function buildEditMesh(
  cells: readonly Cell[],
  get: (x: number, y: number) => Column | undefined,
  pitch: number,
  layer: number,
  limit = Infinity,
  origin: [number, number] = [0, 0],
): DisplayMesh {
  const positions: number[] = [];
  const colors: number[] = [];
  function quad(a: Vertex, b: Vertex, c: Vertex, d: Vertex, color: string) {
    positions.push(...a, ...b, ...c, ...a, ...c, ...d);
    const rgb = Number.parseInt(color.slice(1), 16);
    colors.push(rgb, rgb);
  }
  for (const { x, y, runs } of cells) {
    const count = Math.min(height(runs), limit);
    const top = count * layer;
    const ink = colorAt(runs, count - 1);
    if (!ink) continue;
    const left = (x - origin[0]) * pitch;
    const right = (x + 1 - origin[0]) * pitch;
    const bottom = (y - origin[1]) * pitch;
    const far = (y + 1 - origin[1]) * pitch;
    quad([left, bottom, top], [right, bottom, top], [right, far, top], [left, far, top], ink);
    quad([left, far, 0], [right, far, 0], [right, bottom, 0], [left, bottom, 0], runs[0].color);
    const sides: [number, number, number, number, number, number][] = [
      [x, y - 1, left, bottom, right, bottom],
      [x + 1, y, right, bottom, right, far],
      [x, y + 1, right, far, left, far],
      [x - 1, y, left, far, left, bottom],
    ];
    for (const [nx, ny, ax, ay, bx, by] of sides) {
      const neighbor = Math.min(height(get(nx, ny)), limit);
      if (neighbor >= count) continue;
      let start = 0;
      for (const run of runs) {
        const end = start + run.count;
        const lo = Math.max(start, neighbor) * layer;
        const hi = Math.min(end, count) * layer;
        if (hi > lo) quad([ax, ay, lo], [bx, by, lo], [bx, by, hi], [ax, ay, hi], run.color);
        if (end >= count) break;
        start = end;
      }
    }
  }
  return { positions: Float32Array.from(positions), colors: Uint32Array.from(colors), origin: [origin[0] * pitch, origin[1] * pitch] };
}
