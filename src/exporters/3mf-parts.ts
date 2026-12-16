import type { PrintMesh } from '../core/print.ts';
import type { PaletteEntry } from '../core/model.ts';
import { escapeXml, materialParts, modelStart, package3mf, writeMesh } from './3mf-package.ts';

export function write3mfParts(mesh: PrintMesh, title: string, palette: readonly PaletteEntry[] = []): Uint8Array<ArrayBuffer> {
  const parts = materialParts(mesh, palette);
  const escapedTitle = escapeXml(title);
  const positions = new Float64Array(parts.reduce((n, part) => n + part.positions.length, 0));
  const indices = new Uint32Array(parts.reduce((n, part) => n + part.indices.length, 0));
  const config = ['<?xml version="1.0" encoding="UTF-8"?><config><object id="1" instances_count="1">',
    `<metadata type="object" key="name" value="${escapedTitle}"/>`];
  let positionOffset = 0;
  let indexOffset = 0;
  // PrusaSlicer imports one mesh and uses contiguous triangle ranges as named volumes.
  // Each range has its own vertex indices so adjacent volumes remain individually closed.
  for (const part of parts) {
    positions.set(part.positions, positionOffset);
    for (let i = 0; i < part.indices.length; i++) indices[indexOffset + i] = part.indices[i] + positionOffset / 3;
    const first = indexOffset / 3;
    positionOffset += part.positions.length;
    indexOffset += part.indices.length;
    config.push(`<volume firstid="${first}" lastid="${indexOffset / 3 - 1}">`,
      `<metadata type="volume" key="name" value="${part.name}"/>`,
      '<metadata type="volume" key="volume_type" value="ModelPart"/></volume>');
  }
  config.push('</object></config>');
  const xml = modelStart(title, 'multi-part');
  xml.push(`<object id="1" type="model" name="${escapedTitle}">`);
  writeMesh(xml, positions, indices, mesh.min);
  xml.push('</object>');
  return package3mf(xml, 1, [
    { path: 'Metadata/Slic3r_PE_model.config', contentType: 'application/xml', text: config.join('') },
  ]);
}
