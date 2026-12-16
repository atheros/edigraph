import assert from 'node:assert/strict';
import test from 'node:test';
import type { Cell } from '../src/core/model.ts';
import { buildPrintMesh, type PrintMesh } from '../src/core/print.ts';
import { prepareExport } from '../src/exporters/export.ts';
import { close, column, gold, green, red, sharpProfile } from './fixtures.ts';

const profile = { ...sharpProfile, pitch: 2, layer: 0.2, baseEnabled: true, baseThickness: 1, baseOffset: 1,
  baseColor: '#000000' as const, baseOuter: 0, baseInner: 0 };

function part(mesh: PrintMesh, color: number) {
  const found = mesh.parts?.find(part => part.color === color);
  assert.ok(found);
  return found;
}

function depthAt(part: Pick<PrintMesh, 'positions' | 'indices'>, x: number, y: number) {
  let lowest = Infinity;
  const p = part.positions;
  const edge = (a: number, b: number) => (p[b] - p[a]) * (y - p[a + 1]) - (p[b + 1] - p[a + 1]) * (x - p[a]);
  for (let i = 0; i < part.indices.length; i += 3) {
    const [a, b, c] = [...part.indices.subarray(i, i + 3)].map(index => index * 3);
    if (p[a + 2] !== p[b + 2] || p[a + 2] !== p[c + 2]) continue;
    const signs = [edge(a, b), edge(b, c), edge(c, a)];
    if (signs.every(sign => sign >= 0) || signs.every(sign => sign <= 0)) lowest = Math.min(lowest, p[a + 2]);
  }
  return lowest;
}

function volume({ positions: p, indices }: Pick<PrintMesh, 'positions' | 'indices'>) {
  let sum = 0;
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [...indices.subarray(i, i + 3)].map(index => index * 3);
    sum += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1])
      + p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2])
      + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
  }
  return sum / 6;
}

test('one-layer colors replace backing material while the outer mesh and thicker colors stay the same', async () => {
  const cells = [column(-1, -2, gold), column(0, -2, red, 2), column(1, -2, green)];
  const before = await buildPrintMesh(cells, profile, undefined, true);
  const after = await buildPrintMesh(cells, profile, undefined, true, [], true, 3);
  const { parts, ...outer } = after;
  const { parts: _originalParts, ...originalOuter } = before;
  assert.deepEqual(outer, originalOuter);
  close(volume(part(after, 0xeb404b)), volume(part(before, 0xeb404b)));
  close(depthAt(part(after, 0xeb404b), 3, 1), 1);
  close(depthAt(part(after, 0xffd24a), 1, 1), 0.6);
  close(volume(part(after, 0xffd24a)) - volume(part(before, 0xffd24a)), 2 * 2 * 0.4);
  close(volume(part(after, 0x197345)) - volume(part(before, 0x197345)), 2 * 2 * 0.4);
  close(volume(part(before, 0)) - volume(part(after, 0)), 2 * 2 * 0.8);
  close(parts!.reduce((sum, item) => sum + volume(item), 0), volume(after));
});

test('black top layers displace matching black base material without overlapping it', async () => {
  const mesh = await buildPrintMesh([column(0, 0, profile.baseColor)], profile, undefined, true, [], true, 3);
  const base = mesh.parts?.find(part => part.kind === 'base');
  const relief = mesh.parts?.find(part => part.kind === 'voxels');
  assert.ok(base && relief);
  close(depthAt(relief, 1, 1), 0.6);
  close(volume(base) + volume(relief), volume(mesh));
});

test('depth stops inside the relief and preserves its sides and bottom without a base', async () => {
  const cell: Cell = { x: 0, y: 0, runs: [{ count: 2, color: green }, { count: 1, color: gold }] };
  const mesh = await buildPrintMesh([cell], { ...profile, baseEnabled: false }, undefined, true, [], true, 4);
  const paint = part(mesh, 0xffd24a);
  close(depthAt(paint, 1, 1), 0.2);
  close(depthAt(paint, 0.1, 1), 0.4);
  close(volume(paint) + volume(part(mesh, 0x197345)), volume(mesh));
});

test('a magnet cavity keeps a backing layer under the thickened color', async () => {
  const cells = [column(0, 0, gold)];
  const mesh = await buildPrintMesh(cells, profile, undefined, true, [
    { kind: 'magnet', shape: 'rectangle', id: 'pocket', x: 1, y: 1, width: 1, length: 1, depth: 0.65 },
  ], true, 4);
  const paint = part(mesh, 0xffd24a);
  close(depthAt(paint, 1, 1), 0.85);
  close(depthAt(paint, 0.15, 1), 0.4);
  close(depthAt(part(mesh, 0), 1, 1), 0.65);
  close(volume(paint) + volume(part(mesh, 0)), volume(mesh));
});

test('thin color depth is available for both material-part 3MF profiles with voxels', () => {
  for (const format of ['multi-part', 'multi-extruder'] as const) {
    const options = prepareExport(true, profile, [], { format: '3mf', profile: format, colorDepthLayers: 2 });
    assert.equal(options.colorDepthLayers, 2);
  }
  assert.equal(prepareExport(true, profile, [], { format: '3mf' }).colorDepthLayers, undefined);
  assert.throws(() => prepareExport(true, profile, [], { format: '3mf', profile: 'basic', colorDepthLayers: 3 }), /thin color depth/i);
  assert.throws(() => prepareExport(true, profile, [], { format: '3mf', features: { voxels: false }, colorDepthLayers: 3 }), /thin color depth/i);
});
