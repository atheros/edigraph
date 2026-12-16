import assert from 'node:assert/strict';
import test from 'node:test';
import { DEFAULT_PROFILE, VoxelModel, exampleProject, readProject, writeProject, type Project } from '../src/core/model.ts';
import { column, green, red } from './fixtures.ts';

test('history identifies the saved state after undo and redo, including branches and trimmed history', () => {
  const model = new VoxelModel([], 1);
  const start = model.historyState;
  model.apply('deposit', { x: 0, y: 0, z: 0 }, green);
  assert.notEqual(model.historyState, start);
  model.finish();
  const saved = model.historyState;
  model.undo();
  assert.equal(model.historyState, start);
  model.redo();
  assert.equal(model.historyState, saved);
  model.addPaletteColor({ color: red, name: 'Red' });
  const discarded = model.historyState;
  model.undo();
  assert.equal(model.historyState, saved);
  model.apply('deposit', { x: 1, y: 0, z: 0 }, red);
  model.finish();
  assert.notEqual(model.historyState, discarded);
  assert.equal(model.canRedo, false);
  model.undo();
  assert.equal(model.historyState, saved);
});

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

test('save and load preserve custom attachment defaults and the settings of existing attachments', () => {
  const project: Project = {
    ...exampleProject(),
    profile: {
      ...DEFAULT_PROFILE,
      magnetDefaults: { kind: 'magnet', shape: 'rectangle', width: 7, length: 10, depth: 2 },
      keychainDefaults: { kind: 'keychain', shape: 'slot', diameter: 3, length: 6, frame: 2, rotation: 90 },
    },
    features: [
      { kind: 'magnet', id: 'existing', x: 2, y: 1, shape: 'round', diameter: 8.2, depth: 1.8 },
      { kind: 'keychain', id: 'existing-loop', x: 1, y: 8, diameter: 2.5, frame: 1.5, cutThrough: 'base' },
    ],
  };
  const loaded = readProject(new TextDecoder().decode(writeProject(project)));
  assert.deepEqual(loaded.profile, project.profile);
  assert.deepEqual(loaded.features, project.features);
  assert.throws(() => readProject(JSON.stringify({
    ...project, profile: { ...project.profile, keychainDefaults: { ...project.profile.keychainDefaults, length: 1 } },
  })), /invalid print profile/);
});
