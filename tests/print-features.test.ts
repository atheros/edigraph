import assert from 'node:assert/strict';
import test from 'node:test';
import { centerFeature, DEFAULT_MAGNET, DEFAULT_KEYCHAIN, featureOutlines, type KeychainLoop, type MagnetPocket, type PrintFeature } from '../src/core/features.ts';
import { DEFAULT_PROFILE, exampleProject, readProject, VoxelModel, writeProject } from '../src/core/model.ts';
import { buildPrintMesh, PrintFeatureError, type PrintMesh } from '../src/core/print.ts';
import { write3mfParts } from '../src/exporters/3mf-parts.ts';
import { write3mf } from '../src/exporters/3mf.ts';
import { writeStl } from '../src/exporters/stl.ts';
import { listExportFeatures, prepareExport } from '../src/exporters/export.ts';
import { column, close, green, red } from './fixtures.ts';

const profile = { ...DEFAULT_PROFILE, baseThickness: 2, baseOffset: 0 };
const cells = Array.from({ length: 60 }, (_, i) => column(i % 12 - 6, Math.floor(i / 12) - 2, green));
const round = { ...DEFAULT_MAGNET, id: 'round', x: -7.5, y: 1.25 };
const rectangle: MagnetPocket = { kind: 'magnet', shape: 'rectangle', id: 'rect', x: 7.5, y: 1.25, width: 4, length: 6, depth: 0.9 };
const loop = { ...DEFAULT_KEYCHAIN, id: 'loop', x: 1.25, y: 7.5 };

function horizontalFacesAt(mesh: Pick<PrintMesh, 'origin' | 'indices' | 'positions'>, worldX: number, worldY: number) {
  const x = worldX - mesh.origin[0];
  const y = worldY - mesh.origin[1];
  const levels = new Set<number>();
  const edge = (a: number, b: number) =>
    (mesh.positions[b] - mesh.positions[a]) * (y - mesh.positions[a + 1])
      - (mesh.positions[b + 1] - mesh.positions[a + 1]) * (x - mesh.positions[a]);
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const [a, b, c] = [...mesh.indices.subarray(i, i + 3)].map(index => index * 3);
    const z = mesh.positions[a + 2];
    if (z !== mesh.positions[b + 2] || z !== mesh.positions[c + 2]) continue;
    const sides = [edge(a, b), edge(b, c), edge(c, a)];
    if (sides.every(side => side >= 0) || sides.every(side => side <= 0)) levels.add(z);
  }
  return [...levels].sort((a, b) => a - b);
}

test('round and rectangular magnets cut independent blind cavities from the underside', async () => {
  const mesh = await buildPrintMesh(cells, profile, undefined, true, [round, rectangle, loop]);
  for (const [x, y, depth] of [[round.x, round.y, round.depth], [rectangle.x, rectangle.y, rectangle.depth]]) {
    const faces = horizontalFacesAt(mesh, x, y);
    close(faces[0], depth);
    close(faces.at(-1)!, 2.4);
  }
  close(horizontalFacesAt(mesh, round.x + 4.05, round.y)[0], round.depth);
  close(horizontalFacesAt(mesh, round.x + 4.15, round.y)[0], 0);
  close(horizontalFacesAt(mesh, rectangle.x + 2.1, rectangle.y)[0], 0);
  close(horizontalFacesAt(mesh, rectangle.x, rectangle.y + 3.1)[0], 0);
  assert.ok(mesh.parts?.some(part => part.color === 0x292631));
  assert.ok(writeStl(mesh).length > 84);
  assert.ok(write3mf(mesh, 'Features').length > 0);
  assert.ok(write3mfParts(mesh, 'Features').length > 0);
});

test('selected export geometry can keep one magnet hole while omitting the relief and loop', async () => {
  const features = [round, rectangle, loop];
  assert.deepEqual(listExportFeatures(true, profile, features).magnets.map(feature => feature.id), [round.id, rectangle.id]);
  assert.equal(prepareExport(true, profile, features, { format: 'stl' }).matchesPreview, true);
  const selected = prepareExport(true, profile, features, {
    format: '3mf', profile: 'multi-part', features: { voxels: false, magnetIds: [rectangle.id], loopIds: [] },
  });
  const mesh = await buildPrintMesh(cells, selected.profile, undefined, selected.includeParts, selected.features, selected.voxels);
  assert.equal(selected.matchesPreview, false);
  assert.deepEqual(horizontalFacesAt(mesh, round.x, round.y), [0, profile.baseThickness]);
  assert.deepEqual(horizontalFacesAt(mesh, rectangle.x, rectangle.y), [rectangle.depth, profile.baseThickness]);
  assert.deepEqual(horizontalFacesAt(mesh, loop.x, loop.y + 2.8), []);
  assert.deepEqual(mesh.parts?.map(part => part.color), [0x292631]);
  const relief = prepareExport(true, profile, features, { format: 'stl', features: { base: false } });
  assert.deepEqual(relief.features, []);
  const reliefMesh = await buildPrintMesh(cells, relief.profile, undefined, false, relief.features, relief.voxels);
  close(reliefMesh.max[2], profile.layer);
  assert.throws(() => prepareExport(true, profile, features, { format: 'stl', features: { base: false, loopIds: [loop.id] } }), /include the base/i);
  assert.throws(() => prepareExport(true, profile, features, { format: 'stl', features: { base: false, voxels: false } }), /select the base or voxels/i);
});

test('the default tree loop has an open through-hole and a frame as thick as the base', async () => {
  const project = exampleProject();
  const edge = { ...loop, x: 1.25, y: 40 };
  const mesh = await buildPrintMesh(project.cells, project.profile, undefined, false, [edge]);
  assert.deepEqual(horizontalFacesAt(mesh, edge.x, edge.y + 1.3), []);
  assert.deepEqual(horizontalFacesAt(mesh, edge.x, edge.y + 2.8), [0, 4]);
  assert.deepEqual(horizontalFacesAt(mesh, edge.x, edge.y - 0.5), [0, 4]);
});

test('round keychain cut-through can open the base and every relief layer', async () => {
  const hole = { ...loop, x: 0, y: 4 };
  const stacked = cells.map(cell => cell.x === 0 && cell.y === 2
    ? { ...cell, runs: [{ count: 1, color: red }, { count: 1, color: green }] }
    : cell);
  const y = hole.y + 1.3;
  await assert.rejects(buildPrintMesh(stacked, profile, undefined, true, [hole]), /hole clears the base/);

  const base = await buildPrintMesh(stacked, profile, undefined, true, [{ ...hole, cutThrough: 'base' }]);
  assert.deepEqual(horizontalFacesAt(base, 0.3, y), [2, 2.8]);
  assert.deepEqual(horizontalFacesAt(base, 2.9, y), [0, 2.4]);

  const throughAll: KeychainLoop = { ...hole, cutThrough: 'all' };
  const all = await buildPrintMesh(stacked, profile, undefined, true, [throughAll]);
  assert.deepEqual(horizontalFacesAt(all, -0.3, y), []);
  assert.deepEqual(horizontalFacesAt(all, 0.3, y), []);
  assert.deepEqual(horizontalFacesAt(all, 2.9, y), [0, 2.4]);
  for (const part of all.parts!) {
    assert.deepEqual(horizontalFacesAt({ ...part, origin: all.origin }, 0.3, y), []);
  }
  assert.ok(all.parts?.some(part => part.color === 0xeb404b));
  assert.ok(writeStl(all).length > 84);
  assert.ok(write3mfParts(all, 'Through hole').length > 0);

  const selected = prepareExport(true, profile, [throughAll], { format: 'stl', features: { voxels: false } });
  const baseOnly = await buildPrintMesh(stacked, selected.profile, undefined, false, selected.features, selected.voxels);
  assert.deepEqual(horizontalFacesAt(baseOnly, 0.3, y), []);
  assert.deepEqual(baseOnly.max[2], profile.baseThickness);
});

test('round cut-through settings round-trip and slots keep their clearance rules', async () => {
  const hole = { ...loop, y: 4, cutThrough: 'all' } as const;
  const project = { ...exampleProject(), features: [hole] };
  assert.deepEqual(readProject(new TextDecoder().decode(writeProject(project))).features, [hole]);
  assert.throws(() => readProject(JSON.stringify({ ...project, features: [{ ...hole, cutThrough: 'invalid' }] })),
    /invalid print feature/);

  const { cutThrough, ...anchor } = hole;
  const slot = { ...anchor, shape: 'slot', length: 5 } as const;
  const savedSlot = readProject(JSON.stringify({ ...project, features: [{ ...slot, cutThrough }] })).features!;
  assert.deepEqual(savedSlot, [slot]);
  await assert.rejects(buildPrintMesh(cells, profile, undefined, false, savedSlot), /hole clears the base/);
});

test('a rotated keychain slot keeps its straight sides and fits against a side edge', async () => {
  const slot: KeychainLoop = { ...loop, x: 15, y: 1.25, shape: 'slot', length: 6, rotation: 90 };
  const mesh = await buildPrintMesh(cells, profile, undefined, true, [slot]);
  close(mesh.max[0] + mesh.origin[0], 15 + 0.05 + slot.length + slot.frame
    + (slot.diameter / 2) * (1 / Math.cos(Math.PI / 64) - 1));
  assert.deepEqual(horizontalFacesAt(mesh, 16, slot.y + 0.9), []);
  assert.deepEqual(horizontalFacesAt(mesh, 19.5, slot.y + 0.9), []);
  assert.deepEqual(horizontalFacesAt(mesh, 20.95, slot.y + 0.9), [0, 2]);
  assert.deepEqual(horizontalFacesAt(mesh, 18, slot.y + 1.4), [0, 2]);
  assert.deepEqual(featureOutlines({ ...slot, rotation: 360 }), featureOutlines({ ...slot, rotation: 0 }));
  const project = { ...exampleProject(), features: [slot] };
  assert.deepEqual(readProject(JSON.stringify(project)).features, [slot]);
  assert.throws(() => readProject(JSON.stringify({ ...project, features: [{ ...slot, length: 2 }] })), /invalid print feature/);
  assert.throws(() => readProject(JSON.stringify({ ...project, features: [{ ...slot, rotation: 361 }] })), /invalid print feature/);
});

test('centering uses physical model bounds and preserves the other axis', () => {
  const bounds = { minX: -6, maxX: 5, minY: -2, maxY: 2, height: 1 };
  assert.deepEqual(centerFeature(round, bounds, 2.5, 'both'), { ...round, x: 0, y: 1.25 });
  assert.deepEqual(centerFeature({ ...round, y: 3 }, bounds, 2.5, 'x'), { ...round, x: 0, y: 3 });
  assert.deepEqual(centerFeature(loop, bounds, 2.5, 'x'), { ...loop, x: 0 });
  assert.deepEqual(centerFeature(loop, bounds, 2.5, 'y'), { ...loop, y: 1.25 });
  assert.deepEqual(centerFeature(loop, bounds, 2.5, 'both'), loop);
});

test('print geometry diagnoses unprintable feature placements', async () => {
  const build = (feature: PrintFeature) => buildPrintMesh(cells, profile, undefined, false, [feature]);
  await assert.rejects(build({ ...round, depth: 2 }), /shallower than the base/);
  await assert.rejects(build({ ...round, x: -14 }), /fully inside the base/);
  await assert.rejects(build({ ...loop, y: 12 }), /overlaps the base/);
  await assert.rejects(build({ ...loop, y: 4 }), /hole clears the base/);
  await assert.rejects(buildPrintMesh(cells, { ...profile, baseEnabled: false }, undefined, false, [round]), /enable the base/i);
});

test('a clearance diagnostic identifies the exact loop among mixed print features', async () => {
  const obstructed = { ...loop, id: 'obstructed', x: 7.5, y: 4 };
  await assert.rejects(buildPrintMesh(cells, profile, undefined, false, [loop, round, obstructed]), error => {
    assert.ok(error instanceof PrintFeatureError);
    assert.equal(error.featureId, obstructed.id);
    assert.deepEqual(error.diagnostic, { key: 'diagnostic.printLoopBaseClearance', values: { index: 2 } });
    return true;
  });
});

test('feature edits share undo and redo with voxels and survive a project round-trip', () => {
  const project = exampleProject();
  const model = new VoxelModel(project.cells, undefined, [round]);
  model.editFeature(rectangle.id, rectangle);
  model.apply('paint', { x: 0, y: -11, z: 0 }, red);
  model.finish();
  const moved = { ...rectangle, x: 1 };
  model.editFeature(rectangle.id, moved);
  model.editFeature(round.id);
  model.undo();
  assert.ok(model.features().some(feature => feature.id === round.id));
  model.undo();
  assert.deepEqual(model.features().find(feature => feature.id === rectangle.id), rectangle);
  model.undo();
  assert.equal(model.pick({ x: 0, y: -11, z: 0 }), green);
  model.redo();
  model.redo();
  model.redo();
  assert.equal(model.pick({ x: 0, y: -11, z: 0 }), red);
  assert.deepEqual(model.features(), [moved]);
  const saved = new TextDecoder().decode(writeProject({ ...project, features: model.features() }));
  assert.deepEqual(readProject(saved).features, [moved]);
  assert.throws(() => readProject(JSON.stringify({ ...project, features: [round, round] })), /invalid print feature/);
  assert.equal(readProject(JSON.stringify({ ...project, profile: { ...profile, baseThickness: 0.8 } })).profile.baseThickness, 0.8);
});
