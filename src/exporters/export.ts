import type { ColorDepthLayers } from '../core/color-depth.ts';
import type { MagnetPocket, KeychainLoop, PrintFeature } from '../core/features.ts';
import type { PaletteEntry, Profile } from '../core/model.ts';
import type { PrintMesh } from '../core/print.ts';
import { write3mf } from './3mf.ts';
import { write3mfParts } from './3mf-parts.ts';
import { write3mfMultiExtruder } from './3mf-multi-extruder.ts';
import { writeStl, type StlUnit } from './stl.ts';

export const THREE_MF_PROFILES = ['basic', 'multi-part', 'multi-extruder'] as const;
export type ThreeMfProfile = typeof THREE_MF_PROFILES[number];
export const DEFAULT_THREE_MF_PROFILE = 'multi-extruder';

export type ExportSelection = { base?: boolean; voxels?: boolean; magnetIds?: string[]; loopIds?: string[] };
export type ExportOptions = (
  | { format: '3mf'; profile?: ThreeMfProfile; colorDepthLayers?: ColorDepthLayers }
  | { format: 'stl'; units?: StlUnit }
) & { features?: ExportSelection };
export type ModelFormat = ExportOptions['format'];

export function listExportFeatures(hasVoxels: boolean, profile: Profile, features: readonly PrintFeature[]) {
  const base = hasVoxels && profile.baseEnabled && profile.baseThickness > 0;
  const magnets: (MagnetPocket & { label: string })[] = [];
  const loops: (KeychainLoop & { label: string })[] = [];
  if (base) {
    for (const feature of features) {
      if (feature.kind === 'magnet') magnets.push({ ...feature, label: `Magnet hole ${magnets.length + 1}` });
      else loops.push({ ...feature, label: `Keychain loop ${loops.length + 1}` });
    }
  }
  return { model: { base, voxels: hasVoxels }, magnets, loops };
}

export type ExportFeatures = ReturnType<typeof listExportFeatures>;

function selectIds(available: readonly PrintFeature[], ids: string[] | undefined, name: string) {
  if (!ids) return new Set(available.map(feature => feature.id));
  const known = new Set(available.map(feature => feature.id));
  for (const id of ids) {
    if (!known.has(id)) throw new Error(`Unknown or unavailable ${name}: ${id}`);
  }
  return new Set(ids);
}

export function prepareExport(hasVoxels: boolean, profile: Profile, features: readonly PrintFeature[], options: ExportOptions) {
  if (!hasVoxels) throw new Error('Draw at least one voxel to export a model.');
  const available = listExportFeatures(hasVoxels, profile, features);
  if (options.features?.base && !available.model.base) throw new Error('Enable the base in the print profile to export it.');
  const base = available.model.base && options.features?.base !== false;
  const voxels = options.features?.voxels !== false;
  if (!base && (options.features?.magnetIds?.length || options.features?.loopIds?.length)) {
    throw new Error('Include the base to export magnet holes and keychain loops.');
  }
  if (!base && !voxels) throw new Error('Select the base or voxels to export a model.');
  const magnetIds = selectIds(available.magnets, options.features?.magnetIds, 'magnet hole');
  const loopIds = selectIds(available.loops, options.features?.loopIds, 'keychain loop');
  const selected = base ? features.filter(feature => (feature.kind === 'magnet' ? magnetIds : loopIds).has(feature.id)) : [];
  const includeParts = options.format === '3mf' && (options.profile ?? DEFAULT_THREE_MF_PROFILE) !== 'basic';
  const colorDepthLayers = options.format === '3mf' ? options.colorDepthLayers : undefined;
  if (colorDepthLayers !== undefined && (!includeParts || !voxels)) {
    throw new Error('Thin color depth requires voxels and a Multi Part or Multi Extruder 3MF profile.');
  }
  return {
    profile: profile.baseEnabled === base ? profile : { ...profile, baseEnabled: base },
    features: selected, voxels, includeParts, colorDepthLayers,
    matchesPreview: !includeParts && voxels && base === profile.baseEnabled && selected.length === features.length,
  };
}

export function encodeExport(mesh: PrintMesh, title: string, palette: readonly PaletteEntry[], options: ExportOptions) {
  if (options.format === 'stl') return writeStl(mesh, options.units);
  switch (options.profile ?? DEFAULT_THREE_MF_PROFILE) {
    case 'basic': return write3mf(mesh, title);
    case 'multi-part': return write3mfParts(mesh, title, palette);
    case 'multi-extruder': return write3mfMultiExtruder(mesh, title, palette);
  }
}
