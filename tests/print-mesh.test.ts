import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PROFILE, type Cell } from '../src/core/model.ts';
import { buildPrintMesh } from '../src/core/print.ts';
import { close, column, gold, green, red, sharpProfile } from './fixtures.ts';

test('default print profile adds the expected base border and thickness around negative coordinates', async () => {
  const mesh = await buildPrintMesh([column(-8, -9, green, 2)], DEFAULT_PROFILE);
  assert.deepEqual(mesh.origin, [-20, -22.5]);
  close(mesh.max[0] - mesh.min[0], 7.5);
  close(mesh.max[1] - mesh.min[1], 7.5);
  close(mesh.max[2] - mesh.min[2], 2.8);
});

test('outer relief rounding adds geometry', async () => {
  const unrounded = await buildPrintMesh([column(1, 1, green)], sharpProfile);
  const rounded = await buildPrintMesh([column(1, 1, green)], { ...sharpProfile, reliefOuter: 0.25 });
  assert.ok(rounded.triangleCount > unrounded.triangleCount);
});

test('exact mesh keeps exposed color bands, excludes buried colors and keeps holes open', async () => {
  const cells: Cell[] = [];
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
    if (x === 3 && y === 3) continue;
    cells.push(x === 1 && y === 1
      ? { x, y, runs: [{ count: 1, color: green }, { count: 1, color: red }, { count: 1, color: green }] }
      : x === 0 && y === 0
        ? { x, y, runs: [{ count: 1, color: gold }, { count: 2, color: green }] }
        : column(x, y, green, 3));
  }
  const mesh = await buildPrintMesh(cells, sharpProfile);
  assert.deepEqual(new Set(mesh.colors), new Set([0x197345, 0xffd24a]));
  for (let t = 0; t < mesh.triangleCount; t++) {
    const points = [0, 1, 2].map(j => mesh.indices[t * 3 + j] * 3);
    if (points.every(i => mesh.positions[i + 2] === mesh.max[2])) {
      const xy = [0, 1].map(axis => points.reduce((sum, i) => sum + mesh.positions[i + axis], 0) / 3);
      assert.ok(xy.some(n => n <= 7.5 || n >= 10), 'a top face covered the hole');
    }
  }
});

test('sharp corner-only contact is diagnosed and relief rounding resolves it', async () => {
  const shape = [column(0, 0, green), column(1, 1, gold)];
  await assert.rejects(buildPrintMesh(shape, sharpProfile), /corner-only contact/i);
  const mesh = await buildPrintMesh(shape, { ...sharpProfile, reliefOuter: 0.2 });
  assert.ok(mesh.triangleCount > 24);
});

test('print mesh generation rejects an empty project', async () => {
  await assert.rejects(buildPrintMesh([], DEFAULT_PROFILE), /at least one voxel/);
});
