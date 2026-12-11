import assert from 'node:assert/strict';
import test from 'node:test';
import { VoxelModel } from '../src/core/model.ts';
import { column, gold, green, red } from './fixtures.ts';

test('paint recolors only the targeted layer and merges matching runs', () => {
  const model = new VoxelModel([column(-25, 1, green, 4)]);
  model.apply('paint', { x: -25, y: 1, z: 0 }, red);
  model.apply('paint', { x: -25, y: 1, z: 2 }, gold);
  assert.deepEqual(model.get(-25, 1), [
    { color: red, count: 1 }, { color: green, count: 1 }, { color: gold, count: 1 }, { color: green, count: 1 },
  ]);
  model.apply('paint', { x: -25, y: 1, z: 2 }, green);
  assert.deepEqual(model.get(-25, 1), [{ color: red, count: 1 }, { color: green, count: 3 }]);
});

test('paint leaves empty targets and voxels of the selected color alone', () => {
  const cell = column(0, 0, green);
  const model = new VoxelModel([cell]);
  assert.equal(model.apply('paint', { x: 0, y: 0, z: 1 }, red).size, 0);
  assert.equal(model.apply('paint', { x: 0, y: 0, z: 0 }, green).size, 0);
  assert.deepEqual(model.cells(), [cell]);
});
