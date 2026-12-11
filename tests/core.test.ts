import assert from 'node:assert/strict';
import test from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { buildEditMesh } from '../src/core/edit-mesh.ts';
import { write3mf, write3mfParts, writeStl } from '../src/core/export.ts';
import { DEFAULT_PROFILE, VoxelModel, cellKey, colorAt, exampleProject, height, readProject, type Cell, type Color } from '../src/core/model.ts';
import { buildPrintMesh } from '../src/core/print.ts';

const green: Color = '#197345';
const red: Color = '#eb404b';
const gold: Color = '#ffd24a';
const sharp = { ...DEFAULT_PROFILE, baseEnabled: false, reliefInner: 0, reliefOuter: 0 };
const column = (x: number, y: number, color: Color, count = 1): Cell => ({ x, y, runs: [{ color, count }] });
const close = (actual: number, expected: number) => assert.ok(Math.abs(actual - expected) < 1e-5, `${actual} ≠ ${expected}`);

test('editing a signed column preserves support, orders colors and restores the whole stroke', () => {
  const model = new VoxelModel();
  model.apply('deposit', { x: -25, y: 1, z: 2 }, green);
  model.finish();
  assert.equal(height(model.get(-25, 1)), 3);
  model.apply('paint', { x: -25, y: 1, z: 0 }, red);
  model.apply('paint', { x: -25, y: 1, z: 2 }, gold);
  model.finish();
  model.apply('erase', { x: -25, y: 1, z: 1 }, green);
  model.finish();
  assert.deepEqual(model.get(-25, 1), [{ color: red, count: 1 }, { color: gold, count: 1 }]);
  assert.equal(model.bounds()?.height, 2);
  model.undo();
  assert.equal(colorAt(model.get(-25, 1), 1), green);
  model.undo();
  assert.deepEqual(model.get(-25, 1), [{ color: green, count: 3 }]);
  model.redo();
  assert.equal(colorAt(model.get(-25, 1), 2), gold);
  model.apply('crush', { x: -25, y: 1, z: 1 }, green);
  model.finish();
  assert.equal(model.bounds(), undefined);
  assert.equal(model.canRedo, false);
});

test('fill follows color through one height even under a taller neighbor', () => {
  const model = new VoxelModel([
    column(0, 0, green),
    { x: 1, y: 0, runs: [{ count: 1, color: green }, { count: 1, color: gold }] },
    column(2, 0, red),
    column(3, 0, green),
  ]);
  model.apply('fill', { x: 0, y: 0, z: 0 }, gold);
  model.finish();
  assert.deepEqual(model.get(1, 0), [{ count: 2, color: gold }]);
  assert.equal(colorAt(model.get(3, 0), 0), green);
});

test('edit meshes consult neighbors across a chunk boundary and clip to the selected layer', () => {
  const a = column(-1, 0, green, 2);
  const b = column(0, 0, red, 1);
  const cells = new Map([a, b].map(cell => [cellKey(cell.x, cell.y), cell.runs]));
  const get = (x: number, y: number) => cells.get(cellKey(x, y));
  const mesh = buildEditMesh([a], get, 2.5, 0.4, 1);
  assert.equal(mesh.colors.length, 10);
  const zs = Array.from(mesh.positions.filter((_, i) => i % 3 === 2));
  close(Math.max(...zs), 0.4);
  assert.equal(buildEditMesh([a], get, 2.5, 0.4).colors.length, 12);
});

test('default print profile adds the expected base border and thickness around negative coordinates', async () => {
  const mesh = await buildPrintMesh([column(-8, -9, green, 2)], DEFAULT_PROFILE);
  assert.deepEqual(mesh.origin, [-20, -22.5]);
  close(mesh.max[0] - mesh.min[0], 7.5);
  close(mesh.max[1] - mesh.min[1], 7.5);
  close(mesh.max[2] - mesh.min[2], 1.6);
  const unrounded = await buildPrintMesh([column(1, 1, green)], sharp);
  const rounded = await buildPrintMesh([column(1, 1, green)], { ...sharp, reliefOuter: 0.25 });
  assert.ok(rounded.triangleCount > unrounded.triangleCount);
});

test('edit meshes use a local origin so neighboring far-away voxels stay distinct', () => {
  const first = 2 ** 29;
  const a = column(first, -first, green);
  const b = column(first + 1, -first, gold);
  const mesh = buildEditMesh([a, b], () => undefined, 2.5, 0.4, undefined, [first, -first]);
  assert.deepEqual(mesh.origin, [first * 2.5, -first * 2.5]);
  const xs = new Set(mesh.positions.filter((_, i) => i % 3 === 0));
  assert.deepEqual(xs, new Set([0, 2.5, 5]));
});

test('exact mesh keeps exposed color bands, excludes buried colors and keeps holes open', async () => {
  const cells: Cell[] = [];
  for (let y = 0; y < 5; y++) for (let x = 0; x < 5; x++) {
    if (x === 3 && y === 3) continue;
    cells.push(x === 1 && y === 1
      ? { x, y, runs: [{ count: 1, color: green }, { count: 1, color: red }, { count: 1, color: green }] }
      : x === 0 && y === 0
        ? { x, y, runs: [{ count: 1, color: gold }, { count: 2, color: green }] }
        : column(x, y, green, 3));
  }
  const mesh = await buildPrintMesh(cells, sharp);
  assert.deepEqual(new Set(mesh.colors), new Set([0x197345, 0xffd24a]));
  for (let t = 0; t < mesh.triangleCount; t++) {
    const points = [0, 1, 2].map(j => mesh.indices[t * 3 + j] * 3);
    if (points.every(i => mesh.positions[i + 2] === mesh.max[2])) {
      const xy = [0, 1].map(axis => points.reduce((sum, i) => sum + mesh.positions[i + axis], 0) / 3);
      assert.ok(xy.some(n => n <= 7.5 || n >= 10), 'a top face covered the hole');
    }
  }
});

test('sharp corner-only contact is diagnosed and relief rounding resolves it', async () => {
  const shape = [column(0, 0, green), column(1, 1, gold)];
  await assert.rejects(buildPrintMesh(shape, sharp), /corner-only contact/i);
  const mesh = await buildPrintMesh(shape, { ...sharp, reliefOuter: 0.2 });
  assert.ok(mesh.triangleCount > 24);
});

test('STL and 3MF serialize the same validated tree triangles in millimeters', async () => {
  const project = readProject(JSON.stringify(exampleProject()));
  const mesh = await buildPrintMesh(project.cells, project.profile);
  const stl = writeStl(mesh);
  const view = new DataView(stl.buffer);
  assert.equal(view.getUint32(80, true), mesh.triangleCount);
  assert.equal(stl.length, 84 + 50 * mesh.triangleCount);
  const files = unzipSync(write3mf(mesh, 'Tree & ornaments'));
  const model = strFromU8(files['3D/3dmodel.model']);
  assert.match(model, /unit="millimeter"/);
  assert.match(model, /Tree &amp; ornaments/);
  assert.match(model, /<m:colorgroup/);
  assert.ok(files['_rels/.rels'] && files['[Content_Types].xml']);
  const vertices = [...model.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)]
    .map(match => match.slice(1).map(Number));
  const triangles = [...model.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)" pid="1" p1="(\d+)" p2="(\d+)" p3="(\d+)"\/>/g)];
  assert.equal(triangles.length, mesh.triangleCount);
  for (const [t, match] of triangles.entries()) {
    assert.equal(match[4], match[5]);
    assert.equal(match[5], match[6]);
    for (let i = 0; i < 3; i++) for (let axis = 0; axis < 3; axis++) {
      close(view.getFloat32(84 + 50 * t + 12 + 12 * i + 4 * axis, true), vertices[Number(match[i + 1])][axis]);
    }
  }
});

test('multipart 3MF uses one assembly and closed parts with the same total volume as the preview', async () => {
  const { cells, profile, name } = exampleProject();
  const mesh = await buildPrintMesh(cells, profile, undefined, true);
  function volume({ positions: p, indices }: { positions: Float64Array; indices: Uint32Array }) {
    let result = 0;
    for (let i = 0; i < indices.length; i += 3) {
      const a = 3 * indices[i];
      const b = 3 * indices[i + 1];
      const c = 3 * indices[i + 2];
      result += p[a] * (p[b + 1] * p[c + 2] - p[b + 2] * p[c + 1])
        + p[a + 1] * (p[b + 2] * p[c] - p[b] * p[c + 2])
        + p[a + 2] * (p[b] * p[c + 1] - p[b + 1] * p[c]);
    }
    return result / 6;
  }
  const parts = mesh.parts!;
  assert.equal(parts.length, 5);
  assert.ok(parts.every(part => volume(part) > 0));
  close(parts.reduce((sum, part) => sum + volume(part), 0), volume(mesh));
  const files = unzipSync(write3mfParts(mesh, name));
  const xml = strFromU8(files['3D/3dmodel.model']);
  const config = strFromU8(files['Metadata/Slic3r_PE_model.config']);
  const ranges = [...config.matchAll(/<volume firstid="(\d+)" lastid="(\d+)">/g)];
  assert.equal(ranges.length, 5);
  let count = 0;
  for (const [i, match] of ranges.entries()) {
    assert.equal(Number(match[1]), count);
    count += parts[i].indices.length / 3;
    assert.equal(Number(match[2]) + 1, count);
  }
  assert.equal((xml.match(/<triangle v1=/g) ?? []).length, count);
  assert.equal((xml.match(/<build><item objectid=/g) ?? []).length, 1);
  assert.match(config, /value="#292631"/);
});
