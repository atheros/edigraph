import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_LAYER, VoxelModel } from '../src/core/model.ts';
import { green, red } from './fixtures.ts';

test('deposit fills the support below an elevated target in a negative chunk', () => {
  const model = new VoxelModel();
  assert.deepEqual(model.apply('deposit', { x: -25, y: 1, z: 2 }, green), new Set(['-2,0']));
  assert.deepEqual(model.get(-25, 1), [{ color: green, count: 3 }]);
  assert.deepEqual(model.bounds(), { minX: -25, minY: 1, maxX: -25, maxY: 1, height: 3 });
});

test('deposit adds to the top without replacing existing voxels', () => {
  const model = new VoxelModel();
  model.apply('deposit', { x: 0, y: 0, z: 0 }, green);
  assert.equal(model.apply('deposit', { x: 0, y: 0, z: 0 }, red).size, 0);
  model.apply('deposit', { x: 0, y: 0, z: 1 }, red);
  assert.deepEqual(model.get(0, 0), [{ color: green, count: 1 }, { color: red, count: 1 }]);
});

test('deposit accepts the highest supported layer and rejects targets above it', () => {
  const model = new VoxelModel();
  assert.equal(model.apply('deposit', { x: 0, y: 0, z: MAX_LAYER }, green).size, 0);
  model.apply('deposit', { x: 0, y: 0, z: MAX_LAYER - 1 }, green);
  assert.deepEqual(model.get(0, 0), [{ color: green, count: MAX_LAYER }]);
});
