import assert from 'node:assert/strict';
import test from 'node:test';
import { MAX_LAYER, VoxelModel, type Cell } from '../src/core/model.ts';
import { selectVoxels } from '../src/core/selection.ts';
import { column, gold, green, red } from './fixtures.ts';

const stack: Cell = { x: -1, y: 0, runs: [{ color: green, count: 2 }, { color: red, count: 1 }, { color: gold, count: 1 }] };
const limited = { all: false, layers: 1 };
const all = { all: true, layers: 1 };

test('box selection keeps the starting depth across signed chunks, with an all-layer override', () => {
  const model = new VoxelModel([stack, column(0, 0, green, 2), column(1, 0, red)]);
  const box = { tool: 'box-select', points: [{ x: 0, y: 0 }, { x: -1, y: 0 }], z: 2 } as const;
  assert.deepEqual(selectVoxels(model, box, limited), [
    { ...column(-1, 0, red), z: 2 },
  ]);
  assert.deepEqual(selectVoxels(model, box, { all: false, layers: 2 }), [
    { x: -1, y: 0, z: 1, runs: [{ color: green, count: 1 }, { color: red, count: 1 }] },
    { ...column(0, 0, green), z: 1 },
  ]);
  assert.deepEqual(selectVoxels(model, box, all), [{ ...stack, z: 0 }, { ...column(0, 0, green, 2), z: 0 }]);
});

test('lasso closes around its traced footprint and supports a single-cell click', () => {
  const model = new VoxelModel([column(-2, -2, green), column(0, 0, red), column(2, 2, gold), column(2, -2, gold)]);
  const points = [{ x: -2, y: -2 }, { x: 2, y: -2 }, { x: -2, y: 2 }];
  const lasso = { tool: 'lasso-select', points, z: 0 } as const;
  const selected = selectVoxels(model, lasso, limited);
  assert.equal(selected.length, 3);
  assert.ok(selected.every(({ x, y }) => x + y <= 0));
  assert.deepEqual(selectVoxels(model, { ...lasso, points: [points[0]] }, limited), [{ ...column(-2, -2, green), z: 0 }]);
});

test('cut compacts the source and pasting back restores the original color bands', () => {
  const model = new VoxelModel([stack]);
  const selected = [{ ...column(-1, 0, red), z: 2 }];
  assert.deepEqual(model.editSelection(selected, { remove: true }), new Set(['-1,0']));
  assert.deepEqual(model.get(-1, 0), [{ color: green, count: 2 }, { color: gold, count: 1 }]);
  model.editSelection(selected, { remove: false, offset: { x: 0, y: 0, z: 0 } });
  assert.deepEqual(model.get(-1, 0), stack.runs);
  model.undo();
  assert.equal(model.pick({ x: -1, y: 0, z: 2 }), gold);
  model.undo();
  assert.deepEqual(model.get(-1, 0), stack.runs);
});

test('overlapping moves use the original selection, preserve other voxels, and undo as a unit', () => {
  const first = column(-1, 0, red);
  const second = column(0, 0, gold);
  const third = column(1, 0, green);
  const model = new VoxelModel([first, second, third]);
  const selected = [{ ...first, z: 0 }, { ...second, z: 0 }];
  assert.deepEqual(model.editSelection(selected, { remove: true, offset: { x: 1, y: 0, z: 0 } }), new Set(['-1,0', '0,0']));
  assert.deepEqual(model.get(-1, 0), []);
  assert.deepEqual(model.get(0, 0), first.runs);
  assert.deepEqual(model.get(1, 0), [...second.runs, ...third.runs]);
  model.undo();
  assert.deepEqual(model.get(-1, 0), first.runs);
  assert.deepEqual(model.get(0, 0), second.runs);
  assert.deepEqual(model.get(1, 0), third.runs);
  assert.equal(model.canUndo, false);
  model.redo();
  assert.deepEqual(model.get(1, 0), [...second.runs, ...third.runs]);
});

test('raising follows gap-free deposit rules, and a move that overflows any column is atomic', () => {
  const first = column(-1, 0, red);
  const second = column(-1, 1, green);
  const full = column(0, 1, gold, MAX_LAYER);
  const model = new VoxelModel([first, second, full]);
  const selected = [{ ...first, z: 0 }, { ...second, z: 0 }];
  assert.equal(model.editSelection(selected, { remove: true, offset: { x: 1, y: 0, z: 0 } }), undefined);
  assert.equal(model.canUndo, false);
  assert.deepEqual(model.get(-1, 0), first.runs);
  assert.deepEqual(model.get(-1, 1), second.runs);
  assert.deepEqual(model.get(0, 1), full.runs);
  assert.deepEqual(model.get(0, 0), []);
  model.editSelection(selected, { remove: true, offset: { x: 0, y: 0, z: 1 } });
  assert.deepEqual(model.get(-1, 0), column(-1, 0, red, 2).runs);
  assert.deepEqual(model.get(-1, 1), column(-1, 1, green, 2).runs);
});
