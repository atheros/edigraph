import assert from 'node:assert/strict';
import test from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { DEFAULT_PROFILE, exampleProject } from '../src/core/model.ts';
import { buildPrintMesh } from '../src/core/print.ts';
import { write3mfParts } from '../src/exporters/3mf-parts.ts';
import { close, column } from './fixtures.ts';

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

test('PrusaSlicer 3MF writes one build item with contiguous, independently indexed parts', async () => {
  const { cells, profile, name } = exampleProject();
  const mesh = await buildPrintMesh(cells, profile, undefined, true);
  const parts = mesh.parts;
  assert.ok(parts);
  assert.equal(parts.length, 5);
  assert.ok(parts.every(part => volume(part) > 0));
  close(parts.reduce((sum, part) => sum + volume(part), 0), volume(mesh));

  const files = unzipSync(write3mfParts(mesh, name, [{ color: '#197345', name: 'Matte & "Green"' }]));
  const xml = strFromU8(files['3D/3dmodel.model']);
  const config = strFromU8(files['Metadata/Slic3r_PE_model.config']);
  const ranges = [...config.matchAll(/<volume firstid="(\d+)" lastid="(\d+)">/g)];
  const triangles = [...xml.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"\/>/g)];
  assert.equal(ranges.length, parts.length);
  assert.match(xml, /<build><item objectid="1"\/><\/build>/);
  const names = [...config.matchAll(/key="name" value="([^"]*)"/g)].slice(1).map(match => match[1]);
  assert.equal(names[parts.findIndex(part => part.kind === 'base')], 'Base');
  assert.equal(names[parts.findIndex(part => part.color === 0x197345)], 'Matte &amp; &quot;Green&quot;');
  assert.equal(names[parts.findIndex(part => part.color === 0xeb404b)], '#EB404B');
  let triangleOffset = 0;
  let vertexOffset = 0;
  for (const [i, part] of parts.entries()) {
    const count = part.indices.length / 3;
    assert.equal(Number(ranges[i][1]), triangleOffset);
    assert.equal(Number(ranges[i][2]), triangleOffset + count - 1);
    for (let t = 0; t < count; t++) {
      const actual = triangles[triangleOffset + t].slice(1).map(Number);
      const expected = Array.from(part.indices.subarray(t * 3, t * 3 + 3), index => index + vertexOffset);
      assert.deepEqual(actual, expected);
    }
    triangleOffset += count;
    vertexOffset += part.positions.length / 3;
  }
  assert.equal(triangles.length, triangleOffset);
});

test('PrusaSlicer keeps a matching base and relief in separate named volumes', async () => {
  const color = DEFAULT_PROFILE.baseColor;
  const mesh = await buildPrintMesh([column(0, 0, color)], DEFAULT_PROFILE, undefined, true);
  const files = unzipSync(write3mfParts(mesh, 'Badge', [{ color, name: 'Charcoal' }]));
  const config = strFromU8(files['Metadata/Slic3r_PE_model.config']);
  const names = [...config.matchAll(/type="volume" key="name" value="([^"]*)"/g)].map(match => match[1]);
  assert.deepEqual(names, ['Base', 'Charcoal']);
  assert.ok(mesh.colors.every(rgb => rgb === 0x292631));
});

test('PrusaSlicer 3MF rejects a print mesh built without material parts', async () => {
  const { cells, profile, name } = exampleProject();
  const mesh = await buildPrintMesh(cells, profile);
  assert.throws(() => write3mfParts(mesh, name), /without material parts/);
});
