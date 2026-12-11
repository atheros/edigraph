import assert from 'node:assert/strict';
import test from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { exampleProject } from '../src/core/model.ts';
import { buildPrintMesh } from '../src/core/print.ts';
import { write3mf } from '../src/exporters/3mf.ts';

test('Color 3MF packages the print mesh in millimeters with one color per triangle', async () => {
  const { cells, profile } = exampleProject();
  const mesh = await buildPrintMesh(cells, profile);
  const files = unzipSync(write3mf(mesh, 'Tree & ornaments'));
  const xml = strFromU8(files['3D/3dmodel.model']);
  assert.match(xml, /unit="millimeter"/);
  assert.match(xml, /Tree &amp; ornaments/);
  assert.match(xml, /<m:colorgroup id="1">/);
  assert.match(strFromU8(files['_rels/.rels']), /Target="\/3D\/3dmodel\.model"/);
  assert.match(strFromU8(files['[Content_Types].xml']), /Extension="model"/);

  const vertices = [...xml.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)];
  assert.equal(vertices.length, mesh.positions.length / 3);
  for (const [i, vertex] of vertices.entries()) {
    assert.deepEqual(vertex.slice(1).map(Number), [0, 1, 2].map(axis => mesh.positions[i * 3 + axis] - mesh.min[axis]));
  }

  const colors = [...xml.matchAll(/<m:color color="#([0-9A-F]{6})"\/>/g)].map(match => Number.parseInt(match[1], 16));
  const triangles = [...xml.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)" pid="1" p1="(\d+)" p2="(\d+)" p3="(\d+)"\/>/g)];
  assert.equal(triangles.length, mesh.triangleCount);
  for (const [i, triangle] of triangles.entries()) {
    assert.deepEqual(triangle.slice(1, 4).map(Number), Array.from(mesh.indices.subarray(i * 3, i * 3 + 3)));
    assert.deepEqual(triangle.slice(4, 7).map(index => colors[Number(index)]), Array(3).fill(mesh.colors[i]));
  }
});
