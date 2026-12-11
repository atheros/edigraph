import assert from 'node:assert/strict';
import test from 'node:test';
import { VoxelModel } from '../src/core/model.ts';
import { column, gold, green, red } from './fixtures.ts';

test('undo restores the whole stroke across chunks, including a column edited twice', () => {
  const cells = [column(-1, 0, green, 3), column(0, 0, green)];
  const model = new VoxelModel(cells);
  model.begin();
  model.apply('paint', { x: -1, y: 0, z: 0 }, red);
  model.apply('paint', { x: -1, y: 0, z: 2 }, gold);
  model.apply('crush', { x: 0, y: 0, z: 0 }, green);
  assert.equal(model.finish(), true);

  assert.deepEqual(model.undo(), new Set(['-1,0', '0,0']));
  assert.deepEqual(model.cells(), cells);
  assert.equal(model.canUndo, false);
  assert.equal(model.canRedo, true);
  assert.equal(model.undo().size, 0);
});

test('undo walks committed strokes in reverse order', () => {
  const model = new VoxelModel();
  model.apply('deposit', { x: -25, y: 1, z: 2 }, green);
  model.finish();
  model.apply('paint', { x: -25, y: 1, z: 0 }, red);
  model.apply('paint', { x: -25, y: 1, z: 2 }, gold);
  model.finish();
  model.apply('erase', { x: -25, y: 1, z: 1 }, green);
  model.finish();

  model.undo();
  assert.deepEqual(model.get(-25, 1), [
    { color: red, count: 1 }, { color: green, count: 1 }, { color: gold, count: 1 },
  ]);
  model.undo();
  assert.deepEqual(model.get(-25, 1), [{ color: green, count: 3 }]);
  model.undo();
  assert.equal(model.bounds(), undefined);
});
