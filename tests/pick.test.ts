import assert from 'node:assert/strict';
import test from 'node:test';
import { VoxelModel } from '../src/core/model.ts';
import { green, red } from './fixtures.ts';

test('pick samples the selected height without modifying the model or history', () => {
  const cell = { x: -1, y: 0, runs: [{ color: green, count: 2 }, { color: red, count: 1 }] };
  const model = new VoxelModel([cell]);
  assert.equal(model.pick({ x: -1, y: 0, z: 1 }), green);
  assert.equal(model.pick({ x: -1, y: 0, z: 2 }), red);
  assert.equal(model.pick({ x: -1, y: 0, z: 3 }), undefined);
  assert.equal(model.pick({ x: 0, y: 0, z: 0 }), undefined);
  assert.deepEqual(model.cells(), [cell]);
  assert.equal(model.canUndo, false);
  assert.equal(model.revision, 0);
});
