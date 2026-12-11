import assert from 'node:assert/strict';
import test from 'node:test';
import { VoxelModel } from '../src/core/model.ts';
import { column, gold, green, red } from './fixtures.ts';

test('redo reapplies all changes in the undone stroke', () => {
  const model = new VoxelModel([column(-1, 0, green, 2)]);
  model.apply('paint', { x: -1, y: 0, z: 1 }, gold);
  model.apply('deposit', { x: 0, y: 0, z: 0 }, red);
  model.finish();
  const edited = model.cells();
  model.undo();

  assert.deepEqual(model.redo(), new Set(['-1,0', '0,0']));
  assert.deepEqual(model.cells(), edited);
  assert.equal(model.canUndo, true);
  assert.equal(model.canRedo, false);
  assert.equal(model.redo().size, 0);
});

test('a new edit after undo clears redo history', () => {
  const model = new VoxelModel([column(0, 0, green, 2)]);
  model.apply('paint', { x: 0, y: 0, z: 1 }, gold);
  model.finish();
  model.undo();

  model.apply('paint', { x: 0, y: 0, z: 1 }, green);
  assert.equal(model.finish(), false);
  assert.equal(model.canRedo, true);

  model.apply('crush', { x: 0, y: 0, z: 1 }, red);
  assert.equal(model.finish(), true);
  assert.equal(model.canRedo, false);
  assert.equal(model.redo().size, 0);
  assert.equal(model.bounds(), undefined);
});
