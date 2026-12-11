import assert from 'node:assert/strict';
import test from 'node:test';
import { VoxelModel } from '../src/core/model.ts';
import { column, gold, green, red } from './fixtures.ts';

test('erase removes one voxel and shifts higher voxels down in order', () => {
  const model = new VoxelModel([{ x: -25, y: 1, runs: [
    { color: red, count: 1 }, { color: green, count: 1 }, { color: gold, count: 1 },
  ] }]);
  model.apply('erase', { x: -25, y: 1, z: 1 }, green);
  assert.deepEqual(model.get(-25, 1), [{ color: red, count: 1 }, { color: gold, count: 1 }]);
  assert.equal(model.bounds()?.height, 2);
});

test('erasing the last voxel drops the column and its empty chunk', () => {
  const model = new VoxelModel([column(0, 0, green)]);
  assert.equal(model.apply('erase', { x: 0, y: 0, z: 1 }, green).size, 0);
  model.apply('erase', { x: 0, y: 0, z: 0 }, green);
  assert.deepEqual(model.chunkKeys, []);
  assert.equal(model.bounds(), undefined);
});
