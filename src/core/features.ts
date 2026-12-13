import { DiagnosticError } from './diagnostics.ts';
import type { Bounds } from './model.ts';

export type FeatureTool = 'magnet' | 'keychain';
export type Position = { x: number; y: number };
type FeatureAnchor = Position & { id: string };
export type MagnetSettings = { kind: 'magnet'; depth: number } & (
  { shape: 'round'; diameter: number } | { shape: 'rectangle'; width: number; length: number }
);
export type KeychainCutThrough = 'none' | 'base' | 'all';
export type KeychainSettings = { kind: 'keychain'; diameter: number; frame: number; rotation?: number } & (
  { shape?: 'round'; cutThrough?: KeychainCutThrough } | { shape: 'slot'; length: number }
);
export type MagnetPocket = FeatureAnchor & MagnetSettings;
export type KeychainLoop = FeatureAnchor & KeychainSettings;
export type PrintFeature = MagnetPocket | KeychainLoop;
export type CenterAxis = 'both' | 'x' | 'y';
export type Polygon = [number, number][];

export const DEFAULT_MAGNET = { kind: 'magnet', depth: 1.8, shape: 'round', diameter: 8.2 } as const;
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
  return data.map(value => {
    if (!value || typeof value.id !== 'string' || !value.id || ids.has(value.id)
      || !Number.isFinite(value.x) || !Number.isFinite(value.y)) throw invalid();
    const anchor = { id: value.id, x: value.x, y: value.y };
    ids.add(value.id);
    const settings = readFeatureSettings(value);
    if (!settings) throw invalid();
    return { ...anchor, ...settings };
  });
}

export function readFeatureSettings(data: unknown): MagnetSettings | KeychainSettings | undefined {
  if (!data || typeof data !== 'object') return;
  const { kind, shape, diameter, depth, width, length, frame, rotation, cutThrough } = data as Record<string, unknown>;
  const size = (n: unknown): n is number => typeof n === 'number' && n >= 0.01 && n <= 10000;
  if (kind === 'magnet' && size(depth)) {
    if (shape === 'round' && size(diameter)) return { kind, depth, shape, diameter };
    if (shape === 'rectangle' && size(width) && size(length)) return { kind, depth, shape, width, length };
  }
  if (kind === 'keychain' && size(diameter) && size(frame)) {
    if (rotation !== undefined && (typeof rotation !== 'number' || !Number.isFinite(rotation) || rotation < 0 || rotation > 360)) return;
    const loop = { kind, diameter, frame, ...(rotation !== undefined && { rotation }) } as const;
    if (shape === 'slot' && size(length) && length >= diameter) return { ...loop, shape, length };
    if (shape === 'round' || shape === undefined) {
      if (cutThrough !== undefined && cutThrough !== 'none' && cutThrough !== 'base' && cutThrough !== 'all') return;
      return { ...loop, ...(shape && { shape }), ...(cutThrough !== undefined && { cutThrough }) };
    }
  }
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
