import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PROFILE, MAX_LAYER, VoxelModel, paletteEntries, readProject } from '../src/core/model.ts';
import { column, green, red } from './fixtures.ts';

const savedProject = { version: 1, name: 'Relief', profile: {}, palette: [green, red], cells: [column(-25, 1, green)] };

test('load restores signed columns and normalizes colors and adjacent runs', () => {
  const project = readProject(JSON.stringify({
    ...savedProject,
    profile: { ...DEFAULT_PROFILE, pitch: 1.5 },
    palette: ['#197345', '#EB404B', '#eb404b'],
    cells: [{ x: -25, y: 1, runs: [{ color: '#EB404B', count: 1 }, { color: red, count: 2 }, { color: green, count: 1 }] }],
  }));
  assert.equal(project.name, 'Relief');
  assert.equal(project.profile.pitch, 1.5);
  assert.deepEqual(project.palette, [green, red]);
  assert.deepEqual(paletteEntries(project.palette, project.paletteNames).map(entry => entry.name), ['Pine Green', 'Red']);
  assert.deepEqual(new VoxelModel(project.cells).get(-25, 1), [{ color: red, count: 3 }, { color: green, count: 1 }]);
});

test('load normalizes names for palette colors and generates labels for unnamed colors', () => {
  const project = readProject(JSON.stringify({
    ...savedProject, palette: [green, '#8600ff'], paletteNames: { '#197345': ' Emerald ', '#eb404b': 'Red' },
  }));
  assert.deepEqual(project.paletteNames, { [green]: 'Emerald' });
  assert.deepEqual(paletteEntries(project.palette, project.paletteNames), [
    { color: green, name: 'Emerald' }, { color: '#8600ff', name: 'Color 2' },
  ]);
});

test('load fills absent print profile fields with defaults', () => {
  const profile = { name: 'Earlier profile', pitch: 1.5 };
  const project = readProject(JSON.stringify({ ...savedProject, profile }));
  assert.deepEqual(project.profile, { ...DEFAULT_PROFILE, ...profile });
});

test('load rejects malformed JSON, unsupported versions, and invalid print dimensions', () => {
  assert.throws(() => readProject('{'), SyntaxError);
  assert.throws(() => readProject(JSON.stringify({ ...savedProject, version: 2 })), /not an Edigraph project/);
  assert.throws(() => readProject(JSON.stringify({ ...savedProject, profile: { layer: 0 } })), /invalid print profile/);
});

test('load rejects duplicate columns, invalid runs, and columns above the height limit', () => {
  const [cell] = savedProject.cells;
  assert.throws(() => readProject(JSON.stringify({ ...savedProject, cells: [cell, cell] })), /duplicate voxel columns/);
  assert.throws(() => readProject(JSON.stringify({ ...savedProject, cells: [column(0, 0, green, 0)] })), /invalid voxel color or height/);
  assert.throws(() => readProject(JSON.stringify({ ...savedProject, cells: [column(0, 0, green, MAX_LAYER + 1)] })), /exceeds the supported height/);
});
