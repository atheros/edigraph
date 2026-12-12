import assert from 'node:assert/strict';
import test from 'node:test';
import { exampleProject } from '../src/core/model.ts';
import { buildPrintMesh } from '../src/core/print.ts';
import { writeStl } from '../src/exporters/stl.ts';
import { close } from './fixtures.ts';

test('binary STL writes the print mesh triangles in millimeters with unit normals', async () => {
  const { cells, profile } = exampleProject();
  const mesh = await buildPrintMesh(cells, profile);
  const bytes = writeStl(mesh);
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const inches = writeStl(mesh, 'in');
  const inchView = new DataView(inches.buffer, inches.byteOffset, inches.byteLength);

  assert.match(new TextDecoder().decode(bytes.subarray(0, 80)), /coordinates in millimeters/);
  assert.match(new TextDecoder().decode(inches.subarray(0, 80)), /coordinates in inches/);
  assert.equal(view.getUint32(80, true), mesh.triangleCount);
  assert.equal(inchView.getUint32(80, true), mesh.triangleCount);
  assert.equal(bytes.length, 84 + 50 * mesh.triangleCount);
  for (let triangle = 0; triangle < mesh.triangleCount; triangle++) {
    const offset = 84 + 50 * triangle;
    close(Math.hypot(view.getFloat32(offset, true), view.getFloat32(offset + 4, true), view.getFloat32(offset + 8, true)), 1);
    close(Math.hypot(inchView.getFloat32(offset, true), inchView.getFloat32(offset + 4, true), inchView.getFloat32(offset + 8, true)), 1);
    for (let corner = 0; corner < 3; corner++) {
      const position = mesh.indices[triangle * 3 + corner] * 3;
      for (let axis = 0; axis < 3; axis++) {
        const address = offset + 12 + corner * 12 + axis * 4;
        const coordinate = mesh.positions[position + axis] - mesh.min[axis];
        assert.equal(view.getFloat32(address, true), Math.fround(coordinate));
        assert.equal(inchView.getFloat32(address, true), Math.fround(coordinate / 25.4));
      }
    }
    assert.equal(view.getUint16(offset + 48, true), 0);
  }
});
