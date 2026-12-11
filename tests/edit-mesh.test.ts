import assert from 'node:assert/strict';
import test from 'node:test';
import { buildEditMesh } from '../src/core/edit-mesh.ts';
import { cellKey } from '../src/core/model.ts';
import { close, column, gold, green, red } from './fixtures.ts';

test('edit meshes consult neighbors across a chunk boundary and clip to the selected layer', () => {
  const a = column(-1, 0, green, 2);
  const b = column(0, 0, red, 1);
  const cells = new Map([a, b].map(cell => [cellKey(cell.x, cell.y), cell.runs]));
  const get = (x: number, y: number) => cells.get(cellKey(x, y));
  const mesh = buildEditMesh([a], get, 2.5, 0.4, 1);
  assert.equal(mesh.colors.length, 10);
  const zs = Array.from(mesh.positions.filter((_, i) => i % 3 === 2));
  close(Math.max(...zs), 0.4);
  assert.equal(buildEditMesh([a], get, 2.5, 0.4).colors.length, 12);
});

test('edit meshes use a local origin so neighboring far-away voxels stay distinct', () => {
  const first = 2 ** 29;
  const a = column(first, -first, green);
  const b = column(first + 1, -first, gold);
  const mesh = buildEditMesh([a, b], () => undefined, 2.5, 0.4, undefined, [first, -first]);
  assert.deepEqual(mesh.origin, [first * 2.5, -first * 2.5]);
  const xs = new Set(mesh.positions.filter((_, i) => i % 3 === 0));
  assert.deepEqual(xs, new Set([0, 2.5, 5]));
});
