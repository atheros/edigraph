import { paletteEntries, type Project } from '../core/model.ts';
import { buildPrintMesh } from '../core/print.ts';
import { encodeExport, prepareExport, type ExportOptions } from './export.ts';

export async function exportProject(project: Project, options: ExportOptions) {
  const selected = prepareExport(Boolean(project.cells.length), project.profile, project.features ?? [], options);
  const mesh = await buildPrintMesh(project.cells, selected.profile, undefined, selected.includeParts, selected.features,
    selected.voxels, selected.colorDepthLayers);
  const bytes = encodeExport(mesh, project.name, paletteEntries(project.palette, project.paletteNames), options);
  return { bytes, triangleCount: mesh.triangleCount };
}
