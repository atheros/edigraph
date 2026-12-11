import assert from 'node:assert/strict';
import test from 'node:test';
import { VoxelModel } from '../src/core/model.ts';
import { column, gold, green, red } from './fixtures.ts';

test('fill follows the connected color at one height across chunk boundaries', () => {
  const model = new VoxelModel([
    column(-1, 0, green),
    { x: 0, y: 0, runs: [{ count: 1, color: green }, { count: 1, color: gold }] },
    column(1, 0, red),
    column(2, 0, green),
    column(-2, 1, green),
  ]);
  assert.deepEqual(model.apply('fill', { x: -1, y: 0, z: 0 }, gold), new Set(['-1,0', '0,0']));
  assert.deepEqual(model.get(-1, 0), [{ count: 1, color: gold }]);
  assert.deepEqual(model.get(0, 0), [{ count: 2, color: gold }]);
  assert.deepEqual(model.get(1, 0), [{ count: 1, color: red }]);
  assert.deepEqual(model.get(2, 0), [{ count: 1, color: green }]);
  assert.deepEqual(model.get(-2, 1), [{ count: 1, color: green }]);
});
