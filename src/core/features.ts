import { DiagnosticError } from './diagnostics.ts';
import type { Bounds } from './model.ts';

export type FeatureTool = 'magnet' | 'keychain';
export type Position = { x: number; y: number };
type FeatureAnchor = Position & { id: string };
export type MagnetPocket = FeatureAnchor & { kind: 'magnet'; depth: number } & (
  { shape: 'round'; diameter: number } | { shape: 'rectangle'; width: number; length: number }
);
export type KeychainCutThrough = 'none' | 'base' | 'all';
export type KeychainLoop = FeatureAnchor & { kind: 'keychain'; diameter: number; frame: number; rotation?: number } & (
  { shape?: 'round'; cutThrough?: KeychainCutThrough } | { shape: 'slot'; length: number }
);
export type PrintFeature = MagnetPocket | KeychainLoop;
export type CenterAxis = 'both' | 'x' | 'y';
export type Polygon = [number, number][];

export const DEFAULT_MAGNET = { kind: 'magnet', shape: 'round', diameter: 8.2, depth: 1.8 } as const;
export const DEFAULT_KEYCHAIN = { kind: 'keychain', diameter: 2.5, frame: 1.5 } as const;
const SIDES = 64;

export function isFeatureTool(tool: string): tool is FeatureTool {
  return tool === 'magnet' || tool === 'keychain';
}

export function centerFeature(feature: PrintFeature, bounds: Bounds, pitch: number, axis: CenterAxis): PrintFeature {
  if (axis === 'both' && feature.kind === 'keychain') return feature;
  const { minX, maxX, minY, maxY } = bounds;
  const x = axis === 'y' ? feature.x : (minX + maxX + 1) * pitch / 2;
  const y = axis === 'x' ? feature.y : (minY + maxY + 1) * pitch / 2;
  return { ...feature, x, y };
}

export function readFeatures(data: unknown): PrintFeature[] {
  const invalid = () => new DiagnosticError('diagnostic.projectFeature');
  if (!Array.isArray(data)) throw invalid();
  const ids = new Set<string>();
  const size = (n: unknown) => typeof n === 'number' && n >= 0.01 && n <= 10000;
  return data.map(value => {
    if (!value || typeof value.id !== 'string' || !value.id || ids.has(value.id)
      || !Number.isFinite(value.x) || !Number.isFinite(value.y)) throw invalid();
    const anchor = { id: value.id, x: value.x, y: value.y };
    ids.add(value.id);
    if (value.kind === 'magnet' && size(value.depth)) {
      if (value.shape === 'round' && size(value.diameter)) {
        return { ...anchor, kind: 'magnet', depth: value.depth, shape: 'round', diameter: value.diameter };
      }
      if (value.shape === 'rectangle' && size(value.width) && size(value.length)) {
        return { ...anchor, kind: 'magnet', depth: value.depth, shape: 'rectangle', width: value.width, length: value.length };
      }
    }
    if (value.kind === 'keychain' && size(value.diameter) && size(value.frame)) {
      const { diameter, frame, shape, length, rotation, cutThrough } = value;
      if (rotation !== undefined && (!Number.isFinite(rotation) || rotation < 0 || rotation > 360)) throw invalid();
      const loop = { ...anchor, kind: 'keychain' as const, diameter, frame, ...(rotation !== undefined && { rotation }) };
      if (shape === 'slot' && size(length) && length >= diameter) return { ...loop, shape, length };
      if (shape === 'round' || shape === undefined) {
        if (cutThrough !== undefined && cutThrough !== 'none' && cutThrough !== 'base' && cutThrough !== 'all') throw invalid();
        return { ...loop, ...(shape && { shape }), ...(cutThrough !== undefined && { cutThrough }) };
      }
    }
    throw invalid();
  });
}

function capsule(x: number, y: number, radius: number, extension = 0): Polygon {
  // Keep the specified clearance across the flats of the polygon.
  const vertexRadius = radius / Math.cos(Math.PI / SIDES);
  return Array.from({ length: SIDES }, (_, i) => {
    const angle = (2 * i + 1) * Math.PI / SIDES;
    const centerY = i < SIDES / 2 ? y + extension : y;
    return [x + vertexRadius * Math.cos(angle), centerY + vertexRadius * Math.sin(angle)];
  });
}

export function featureOutlines(feature: PrintFeature, origin: readonly [number, number] = [0, 0]) {
  const x = feature.x - origin[0];
  const y = feature.y - origin[1];
  if (feature.kind === 'magnet') {
    if (feature.shape === 'round') return { outer: capsule(x, y, feature.diameter / 2) };
    const w = feature.width / 2;
    const l = feature.length / 2;
    const outer: Polygon = [[x - w, y - l], [x + w, y - l], [x + w, y + l], [x - w, y + l]];
    return { outer };
  }
  const holeCenter = feature.diameter / 2 + 0.05;
  const extension = feature.shape === 'slot' ? feature.length - feature.diameter : 0;
  const radius = (feature.diameter / 2) / Math.cos(Math.PI / SIDES) + feature.frame;
  const outer: Polygon = [[-radius, -feature.frame], [radius, -feature.frame]];
  for (let i = 0; i <= SIDES / 2; i++) {
    const angle = i * 2 * Math.PI / SIDES;
    outer.push([radius * Math.cos(angle), holeCenter + extension + radius * Math.sin(angle)]);
  }
  const hole = capsule(0, holeCenter, feature.diameter / 2, extension);
  const rotation = -((feature.rotation ?? 0) % 360) * Math.PI / 180;
  const cos = Math.cos(rotation);
  const sin = Math.sin(rotation);
  const place = (polygon: Polygon): Polygon =>
    polygon.map(([u, v]) => [x + u * cos - v * sin, y + u * sin + v * cos]);
  return { outer: place(outer), hole: place(hole) };
}
