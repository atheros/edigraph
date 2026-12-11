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

test('a palette recolor is undone and redone in order with drawing edits', () => {
  const swatch = { color: green, name: 'Pine Green' };
  const edited = { color: gold, name: 'Brass' };
  const model = new VoxelModel([column(-1, 0, green, 2), column(0, 0, green), column(24, 0, red)], undefined, [], [swatch]);
  model.apply('paint', { x: -1, y: 0, z: 1 }, gold);
  model.finish();
  assert.deepEqual(model.editPaletteColor(green, edited)?.chunks, new Set(['-1,0', '0,0']));
  model.apply('deposit', { x: 0, y: 0, z: 1 }, gold);
  model.finish();

  model.undo();
  assert.deepEqual(model.get(0, 0), [{ count: 1, color: gold }]);
  assert.deepEqual(model.undo(), new Set(['-1,0', '0,0']));
  assert.deepEqual(model.palette, [swatch]);
  assert.deepEqual(model.get(-1, 0), [{ count: 1, color: green }, { count: 1, color: gold }]);
  model.undo();
  assert.deepEqual(model.get(-1, 0), [{ count: 2, color: green }]);

  model.redo();
  model.redo();
  model.redo();
  assert.deepEqual(model.palette, [edited]);
  assert.deepEqual(model.get(-1, 0), [{ count: 2, color: gold }]);
  assert.equal(model.pick({ x: 24, y: 0, z: 0 }), red);
  assert.deepEqual(model.get(0, 0), [{ count: 2, color: gold }]);
});

test('renaming and deleting an unused swatch can be undone and redone', () => {
  const swatch = { color: green, name: 'Pine Green' };
  const model = new VoxelModel([], undefined, [], [swatch]);
  assert.equal(model.editPaletteColor(green, swatch), undefined);
  assert.equal(model.canUndo, false);

  const renamed = { ...swatch, name: 'Forest PLA' };
  assert.equal(model.editPaletteColor(green, renamed)?.chunks.size, 0);
  assert.equal(model.editPaletteColor(green)?.chunks.size, 0);
  assert.deepEqual(model.palette, []);
  model.undo();
  assert.deepEqual(model.palette, [renamed]);
  model.undo();
  assert.deepEqual(model.palette, [swatch]);
  model.redo();
  assert.deepEqual(model.palette, [renamed]);
  model.redo();
  assert.deepEqual(model.palette, []);
});
