import type { Cell } from './core/model.ts';

/** Render the top colors of the actual voxel columns at tile scale. */
export function projectThumbnail(cells: readonly Cell[]): string | undefined {
  if (!cells.length) return;
  const canvas = document.createElement('canvas');
  canvas.width = 152;
  canvas.height = 96;
  const context = canvas.getContext('2d');
  if (!context) return;
  let { x: minX, y: minY, x: maxX, y: maxY } = cells[0];
  for (const { x, y } of cells) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
  }
  const width = maxX - minX + 1;
  const height = maxY - minY + 1;
  const fit = Math.min(140 / width, 88 / height, 12);
  const scale = fit >= 1 ? Math.floor(fit) : fit;
  const left = Math.round((canvas.width - width * scale) / 2);
  const top = Math.round((canvas.height - height * scale) / 2);
  for (const { x, y, runs } of cells) {
    context.fillStyle = runs[runs.length - 1].color;
    context.fillRect(left + Math.floor((x - minX) * scale), top + Math.floor((maxY - y) * scale),
      Math.max(1, scale), Math.max(1, scale));
  }
  return canvas.toDataURL();
}
