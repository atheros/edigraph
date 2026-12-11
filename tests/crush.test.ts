import assert from 'node:assert/strict';
import test from 'node:test';
import { VoxelModel } from '../src/core/model.ts';
import { column, green, red } from './fixtures.ts';

test('crush clears the entire occupied column and leaves its neighbor intact', () => {
  const neighbor = column(-24, 1, red);
  const model = new VoxelModel([column(-25, 1, green, 3), neighbor]);
  assert.equal(model.apply('crush', { x: -25, y: 1, z: 3 }, red).size, 0);
  assert.deepEqual(model.apply('crush', { x: -25, y: 1, z: 1 }, red), new Set(['-2,0']));
  assert.deepEqual(model.cells(), [neighbor]);
  assert.deepEqual(model.chunkKeys, ['-1,0']);
  assert.deepEqual(model.bounds(), { minX: -24, minY: 1, maxX: -24, maxY: 1, height: 1 });
});
