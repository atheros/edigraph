import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PROFILE, VoxelModel, exampleProject, readProject, writeProject, type Project } from '../src/core/model.ts';
import { column, green, red } from './fixtures.ts';

test('save writes UTF-8 project data with the edited voxels, palette, and applied print profile', () => {
  const model = new VoxelModel([column(-25, 2, green, 2)]);
  model.apply('paint', { x: -25, y: 2, z: 1 }, red);
  model.finish();
  const project: Project = {
    version: 1,
    name: 'Świąteczny magnes',
    cells: model.cells(),
    profile: { ...DEFAULT_PROFILE, name: 'Thin relief', pitch: 1.25, layer: 0.2, baseEnabled: false, colorMode: 'rgb' },
    palette: [green, red],
    paletteNames: { [green]: 'Zieleń', [red]: 'Czerwień' },
  };

  const text = new TextDecoder('utf-8', { fatal: true }).decode(writeProject(project));
  assert.match(text, /Świąteczny magnes/);
  assert.deepEqual(JSON.parse(text), {
    ...project,
    cells: [{ x: -25, y: 2, runs: [{ color: green, count: 1 }, { color: red, count: 1 }] }],
  });
  assert.deepEqual(readProject(text).paletteNames, project.paletteNames);
});

test('save and load round-trip the example project with canonical zero coordinates', () => {
  const project = exampleProject();
  // JSON stores negative zero as zero, which identifies the same voxel column.
  const cells = project.cells.map(cell => ({ ...cell, x: cell.x === 0 ? 0 : cell.x, y: cell.y === 0 ? 0 : cell.y }));
  assert.deepEqual(readProject(new TextDecoder().decode(writeProject(project))), { ...project, cells });
});
