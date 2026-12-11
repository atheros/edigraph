import type { PrintMesh } from '../core/print.ts';
import { hexColor, modelStart, package3mf, writeMesh } from './3mf-package.ts';

export function write3mf(mesh: PrintMesh, title: string): Uint8Array<ArrayBuffer> {
  const colors = [...new Set(mesh.colors)];
  const palette = new Map(colors.map((color, index) => [color, index]));
  const xml = modelStart(title, 'color');
  xml.push('<m:colorgroup id="1">', ...colors.map(color => `<m:color color="${hexColor(color)}"/>`),
    '</m:colorgroup><object id="2" type="model" pid="1" pindex="0">');
  writeMesh(xml, mesh.positions, mesh.indices, mesh.min, t => {
    const color = palette.get(mesh.colors[t]);
    return ` pid="1" p1="${color}" p2="${color}" p3="${color}"`;
  });
  xml.push('</object>');
  return package3mf(xml, 2);
}
