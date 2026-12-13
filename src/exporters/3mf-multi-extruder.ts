import { DiagnosticError } from '../core/diagnostics.ts';
import type { PaletteEntry } from '../core/model.ts';
import type { PrintMesh } from '../core/print.ts';
import { escapeXml, hexColor, modelStart, package3mf, writeMesh } from './3mf-package.ts';

export function write3mfMultiExtruder(mesh: PrintMesh, title: string, palette: readonly PaletteEntry[] = []): Uint8Array<ArrayBuffer> {
  const parts = mesh.parts;
  if (!parts?.length) throw new DiagnosticError('diagnostic.exportNoParts');
  if (parts.length > 64) throw new DiagnosticError('diagnostic.exportFilamentLimit');

  const assemblyId = parts.length + 1;
  const escapedTitle = escapeXml(title);
  const names = new Map(palette.map(({ color, name }) => [color.toUpperCase(), name]));
  const colors = parts.map(part => hexColor(part.color));
  const xml = modelStart(title, 'multi-extruder');
  const config = ['<?xml version="1.0" encoding="UTF-8"?><config>', `<object id="${assemblyId}">`,
    `<metadata key="name" value="${escapedTitle}"/>`, '<metadata key="extruder" value="1"/>'];
  const components: string[] = [];

  for (const [index, part] of parts.entries()) {
    const slot = index + 1;
    const color = colors[index];
    const name = escapeXml(names.get(color) || color);
    components.push(`<component objectid="${slot}"/>`);
    xml.push(`<object id="${slot}" type="model" name="${name}">`);
    writeMesh(xml, part.positions, part.indices, mesh.min);
    xml.push('</object>');
    config.push(`<part id="${slot}" subtype="normal_part">`, `<metadata key="name" value="${name}"/>`,
      `<metadata key="extruder" value="${slot}"/>`, '</part>');
  }

  xml.push(`<object id="${assemblyId}" type="model" name="${escapedTitle}"><components>`, ...components, '</components></object>');
  config.push('</object><plate><metadata key="plater_id" value="1"/><model_instance>',
    `<metadata key="object_id" value="${assemblyId}"/>`, '<metadata key="instance_id" value="0"/>',
    '</model_instance></plate></config>');
  const projectSettings = {
    name: 'project_settings',
    filament_colour: colors,
    filament_settings_id: colors.map(() => 'Generic PLA'),
    filament_type: colors.map(() => 'PLA'),
    // Purge calculations use the diameter and support flag for every filament slot.
    filament_diameter: colors.map(() => '1.75'),
    filament_is_support: colors.map(() => '0'),
  };

  return package3mf(xml, assemblyId, [
    { path: 'Metadata/model_settings.config', contentType: 'application/xml', text: config.join('') },
    { path: 'Metadata/project_settings.config', contentType: 'application/json', text: JSON.stringify(projectSettings) },
  ]);
}
