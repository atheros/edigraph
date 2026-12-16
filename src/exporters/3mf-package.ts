import { strToU8, zipSync } from 'fflate';
import { DiagnosticError } from '../core/diagnostics.ts';
import type { PaletteEntry } from '../core/model.ts';
import type { PrintMesh } from '../core/print.ts';

export function escapeXml(value: string) {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, '').replace(/[&<>"']/g, character =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&apos;' })[character]!);
}

export const hexColor = (color: number) => `#${color.toString(16).padStart(6, '0').toUpperCase()}`;

export function materialParts(mesh: PrintMesh, palette: readonly PaletteEntry[]) {
  if (!mesh.parts?.length) throw new DiagnosticError('diagnostic.exportNoParts');
  const names = new Map(palette.map(({ color, name }) => [color.toUpperCase(), name]));
  return mesh.parts.map(part => {
    const color = part.kind === 'base' ? '#000000' : hexColor(part.color);
    const name = part.kind === 'base' ? 'Base' : names.get(color) || color;
    return { positions: part.positions, indices: part.indices, color, name: escapeXml(name) };
  });
}

export function modelStart(title: string, profile: 'basic' | 'multi-part' | 'multi-extruder') {
  let extension = '';
  let metadata = '';
  if (profile === 'basic') {
    extension = ' xmlns:m="http://schemas.microsoft.com/3dmanufacturing/material/2015/02" requiredextensions="m"';
  } else if (profile === 'multi-part') {
    extension = ' xmlns:slic3rpe="http://schemas.slic3r.org/3mf/2017/06"';
    metadata = '<metadata name="slic3rpe:Version3mf">1</metadata>';
  }
  return ['<?xml version="1.0" encoding="UTF-8"?>',
    `<model unit="millimeter" xml:lang="en-US" xmlns="http://schemas.microsoft.com/3dmanufacturing/core/2015/02"${extension}>`,
    metadata, `<metadata name="Title">${escapeXml(title)}</metadata>`,
    '<metadata name="Application">Edigraph</metadata>', '<resources>'];
}

export function writeMesh(xml: string[], positions: Float64Array, indices: Uint32Array, min: PrintMesh['min'], properties?: (t: number) => string) {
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

export function package3mf(xml: string[], object: number,
  settings: { path: string; contentType: string; text: string }[] = []): Uint8Array<ArrayBuffer> {
  xml.push(`</resources><build><item objectid="${object}"/></build></model>`);
  const contentTypes = settings.map(({ path, contentType }) => `<Override PartName="/${path}" ContentType="${contentType}"/>`).join('');
  const output = zipSync({
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="model" ContentType="application/vnd.ms-package.3dmanufacturing-3dmodel+xml"/>${contentTypes}</Types>`),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rel0" Type="http://schemas.microsoft.com/3dmanufacturing/2013/01/3dmodel" Target="/3D/3dmodel.model"/></Relationships>'),
    '3D/3dmodel.model': strToU8(xml.join('')),
    ...Object.fromEntries(settings.map(({ path, text }) => [path, strToU8(text)])),
  }, { level: 6 });
  return new Uint8Array(output);
}
