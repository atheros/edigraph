import { strToU8 } from 'fflate';
import { DiagnosticError } from '../core/diagnostics.ts';
import type { PrintMesh } from '../core/print.ts';

export const STL_UNITS = ['mm', 'in'] as const;
export type StlUnit = typeof STL_UNITS[number];

export function writeStl(mesh: PrintMesh, units: StlUnit = 'mm'): Uint8Array<ArrayBuffer> {
  const divisor = units === 'in' ? 25.4 : 1;
  const unitName = units === 'in' ? 'inches' : 'millimeters';
  const output = new Uint8Array(84 + mesh.triangleCount * 50);
  output.set(strToU8(`Edigraph | coordinates in ${unitName}`));
  const data = new DataView(output.buffer);
  data.setUint32(80, mesh.triangleCount, true);
  for (let t = 0; t < mesh.triangleCount; t++) {
    const a = mesh.indices[t * 3] * 3;
    const b = mesh.indices[t * 3 + 1] * 3;
    const c = mesh.indices[t * 3 + 2] * 3;
    const x = (index: number) => Math.fround((mesh.positions[index] - mesh.min[0]) / divisor);
    const y = (index: number) => Math.fround((mesh.positions[index + 1] - mesh.min[1]) / divisor);
    const z = (index: number) => Math.fround((mesh.positions[index + 2] - mesh.min[2]) / divisor);
    const ux = x(b) - x(a);
    const uy = y(b) - y(a);
    const uz = z(b) - z(a);
    const vx = x(c) - x(a);
    const vy = y(c) - y(a);
    const vz = z(c) - z(a);
    const nx = uy * vz - uz * vy;
    const ny = uz * vx - ux * vz;
    const nz = ux * vy - uy * vx;
    const length = Math.hypot(nx, ny, nz);
    if (!length || !Number.isFinite(length)) throw new DiagnosticError('diagnostic.exportStlPrecision');
    const offset = 84 + t * 50;
    [nx / length, ny / length, nz / length].forEach((value, i) => data.setFloat32(offset + i * 4, value, true));
    [a, b, c].forEach((vertex, i) => {
      [x(vertex), y(vertex), z(vertex)].forEach((value, axis) => data.setFloat32(offset + 12 + i * 12 + axis * 4, value, true));
    });
  }
  return output;
}
