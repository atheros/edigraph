import { strToU8, zipSync } from 'fflate';
import type { PrintMesh } from './print.ts';

export type ModelFormat = 'stl' | '3mf' | '3mf-parts';

export function writeStl(mesh: PrintMesh): Uint8Array<ArrayBuffer> {
  const output = new Uint8Array(84 + mesh.triangleCount * 50);
  output.set(strToU8('Edigraph | coordinates in millimeters'));
  const data = new DataView(output.buffer);
  data.setUint32(80, mesh.triangleCount, true);
  for (let t = 0; t < mesh.triangleCount; t++) {
    const a = mesh.indices[t * 3] * 3;
    const b = mesh.indices[t * 3 + 1] * 3;
    const c = mesh.indices[t * 3 + 2] * 3;
    const x = (index: number) => Math.fround(mesh.positions[index] - mesh.min[0]);
    const y = (index: number) => Math.fround(mesh.positions[index + 1] - mesh.min[1]);
    const z = (index: number) => Math.fround(mesh.positions[index + 2] - mesh.min[2]);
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
    if (!length || !Number.isFinite(length)) throw new Error('A feature is below STL precision. Try 3MF or increase its size.');
    const offset = 84 + t * 50;
    [nx / length, ny / length, nz / length].forEach((value, i) => data.setFloat32(offset + i * 4, value, true));
    [a, b, c].forEach((vertex, i) => {
      [x(vertex), y(vertex), z(vertex)].forEach((value, axis) => data.setFloat32(offset + 12 + i * 12 + axis * 4, value, true));
    });
  }
  return output;
}

function escapeXml(value: string) {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"']/g, character =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]!);
}

const hexColor = (color: number) => `#${color.toString(16).padStart(6, '0').toUpperCase()}`;

function modelStart(title: string, mode: 'color' | 'prusa') {
  const extension = mode === 'color'
    ? ' xmlns:m="http://schemas.microsoft.com/3dmanufacturing/material/2015/02" requiredextensions="m"'
    : ' xmlns:slic3rpe="http://schemas.slic3r.org/3mf/2017/06"';
  const metadata = mode === 'prusa' ? '<metadata name="slic3rpe:Version3mf">1</metadata>' : '';
  return ['<?xml version="1.0" encoding="UTF-8"?>',
    `<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"${extension}>`,
    metadata, `<metadata name="Title">${escapeXml(title)}</metadata>`,
    '<metadata name="Application">Edigraph</metadata>', '<resources>'];
}

function writeMesh(xml: string[], positions: Float64Array, indices: Uint32Array, min: PrintMesh['min'], properties?: (t: number) => string) {
  xml.push('<mesh><vertices>');
  for (let i = 0; i < positions.length; i += 3) {
    xml.push(`<vertex x="${positions[i] - min[0]}" y="${positions[i + 1] - min[1]}" z="${positions[i + 2] - min[2]}"/>`);
  }
  xml.push('</vertices><triangles>');
  for (let i = 0; i < indices.length; i += 3) {
    xml.push(`<triangle v1="${indices[i]}" v2="${indices[i + 1]}" v3="${indices[i + 2]}"${properties?.(i / 3) ?? ''}/>`);
  }
  xml.push('</triangles></mesh>');
}

function package3mf(xml: string[], object: number, partConfig?: string): Uint8Array<ArrayBuffer> {
  xml.push(`</resources><build><item objectid="${object}"/></build></model>`);
  const configType = partConfig ? '<Default Extension="config" ContentType="application/xml"/>' : '';
  const output = zipSync({
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>${configType}</Types>`),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/></Relationships>'),
    '3D/3dmodel.model': strToU8(xml.join('')),
    ...(partConfig ? { 'Metadata/Slic3r_PE_model.config': strToU8(partConfig) } : {}),
  }, { level: 6 });
  return new Uint8Array(output);
}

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

export function write3mfParts(mesh: PrintMesh, title: string): Uint8Array<ArrayBuffer> {
  if (!mesh.parts?.length) throw new Error('The print was built without material parts.');
  const escapedTitle = escapeXml(title);
  const positions = new Float64Array(mesh.parts.reduce((n, part) => n + part.positions.length, 0));
  const indices = new Uint32Array(mesh.parts.reduce((n, part) => n + part.indices.length, 0));
  const config = ['<?xml version="1.0" encoding="UTF-8"?><config><object id="1" instances_count="1">',
    `<metadata type="object" key="name" value="${escapedTitle}"/>`];
  let positionOffset = 0;
  let indexOffset = 0;
  // PrusaSlicer imports one mesh and uses contiguous triangle ranges as named volumes.
  // Each range has its own vertex indices so adjacent volumes remain individually closed.
  for (const part of mesh.parts) {
    positions.set(part.positions, positionOffset);
    for (let i = 0; i < part.indices.length; i++) indices[indexOffset + i] = part.indices[i] + positionOffset / 3;
    const first = indexOffset / 3;
    positionOffset += part.positions.length;
    indexOffset += part.indices.length;
    config.push(`<volume firstid="${first}" lastid="${indexOffset / 3 - 1}">`,
      `<metadata type="volume" key="name" value="${hexColor(part.color)}"/>`,
      '<metadata type="volume" key="volume_type" value="ModelPart"/></volume>');
  }
  config.push('</object></config>');
  const xml = modelStart(title, 'prusa');
  xml.push(`<object id="1" type="model" name="${escapedTitle}">`);
  writeMesh(xml, positions, indices, mesh.min);
  xml.push('</object>');
  return package3mf(xml, 1, config.join(''));
}
