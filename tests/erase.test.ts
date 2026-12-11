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

test('deleting a palette color compacts all matching columns and is one undo step', () => {
  const cells = [column(-25, 0, green, 3), { x: 0, y: 0, runs: [
    { color: green, count: 1 }, { color: red, count: 2 }, { color: green, count: 1 }, { color: red, count: 1 },
  ] }, column(24, 0, gold)];
  const palette = [{ color: green, name: 'Pine Green' }, { color: red, name: 'Red' }];
  const model = new VoxelModel(cells, undefined, [], palette);
  assert.deepEqual(model.editPaletteColor(green)?.chunks, new Set(['-2,0', '0,0']));
  assert.deepEqual(model.get(-25, 0), []);
  assert.deepEqual(model.get(0, 0), [{ color: red, count: 3 }]);
  assert.deepEqual(model.get(24, 0), cells[2].runs);
  assert.deepEqual(model.bounds(), { minX: 0, minY: 0, maxX: 24, maxY: 0, height: 3 });
  assert.deepEqual(model.palette, palette.slice(1));

  model.undo();
  assert.equal(model.canUndo, false);
  assert.deepEqual(model.get(-25, 0), cells[0].runs);
  assert.deepEqual(model.get(0, 0), cells[1].runs);
  assert.deepEqual(model.palette, palette);
  model.redo();
  assert.deepEqual(model.get(-25, 0), []);
  assert.deepEqual(model.get(0, 0), [{ color: red, count: 3 }]);
  assert.deepEqual(model.palette, palette.slice(1));
});
