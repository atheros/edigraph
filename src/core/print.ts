import { DiagnosticError } from './diagnostics.ts';
import createManifold, { type CrossSection, type Manifold, type ManifoldToplevel, type Vec2 } from 'manifold-3d';
import type { ColorDepthLayers } from './color-depth.ts';
import { featureOutlines, type KeychainCutThrough, type PrintFeature } from './features.ts';
import { cellKey, colorAt, height, type Cell, type Color, type Profile } from './model.ts';

type MeshGeometry = {
  positions: Float64Array;
  indices: Uint32Array;
};
export type PrintPart = MeshGeometry & { kind: 'base' | 'voxels'; color: number };
export type BackingOutline = { origin: [number, number]; contours: Vec2[][] };
export type PrintMesh = MeshGeometry & {
  colors: Uint32Array;
  min: [number, number, number];
  max: [number, number, number];
  origin: [number, number];
  triangleCount: number;
  parts?: PrintPart[];
  backing?: BackingOutline;
};

type FeatureDiagnosticKey = 'diagnostic.printMagnetDepth' | 'diagnostic.printMagnetPlacement'
  | 'diagnostic.printLoopFrame' | 'diagnostic.printLoopBaseClearance' | 'diagnostic.printLoopClearance';

export class PrintFeatureError extends DiagnosticError<FeatureDiagnosticKey> {
  readonly featureId: string;

  constructor(key: FeatureDiagnosticKey, featureId: string, index: number) {
    super(key, { index });
    this.featureId = featureId;
  }
}

export function printPreviewInfo(mesh: PrintMesh, includeMesh: boolean) {
  const { min, max, triangleCount } = mesh;
  return {
    min, max, triangleCount,
    ...(includeMesh && { mesh: {
      origin: mesh.origin,
      positions: Array.from(mesh.positions), indices: Array.from(mesh.indices), colors: Array.from(mesh.colors),
    } }),
  };
}

let runtime: Promise<ManifoldToplevel> | undefined;

export function loadGeometry(wasmUrl?: string) {
  runtime ??= createManifold(wasmUrl ? { locateFile: () => wasmUrl } : undefined).then(module => {
    module.setup();
    return module;
  }).catch(error => {
    runtime = undefined;
    throw error;
  });
  return runtime;
}

function rectangle(x: number, y: number, right: number, pitch: number): Vec2[] {
  return [[x * pitch, y * pitch], [right * pitch, y * pitch], [right * pitch, (y + 1) * pitch], [x * pitch, (y + 1) * pitch]];
}

function validateMesh(positions: Float64Array, indices: Uint32Array) {
  const edges = new Map<number, number>();
  const stride = positions.length / 3;
  if (!positions.every(Number.isFinite) || !indices.length || indices.length % 3 || stride ** 2 > Number.MAX_SAFE_INTEGER) {
    throw new DiagnosticError('diagnostic.printRange');
  }
  for (let i = 0; i < indices.length; i += 3) {
    const [a, b, c] = [indices[i], indices[i + 1], indices[i + 2]];
    if (a === b || b === c || c === a || Math.max(a, b, c) >= stride) throw new DiagnosticError('diagnostic.printTriangle');
    const u = [positions[b * 3] - positions[a * 3], positions[b * 3 + 1] - positions[a * 3 + 1], positions[b * 3 + 2] - positions[a * 3 + 2]];
    const v = [positions[c * 3] - positions[a * 3], positions[c * 3 + 1] - positions[a * 3 + 1], positions[c * 3 + 2] - positions[a * 3 + 2]];
    if (!Math.hypot(u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0])) {
      throw new DiagnosticError('diagnostic.printFeatureSmall');
    }
    for (const [from, to] of [[a, b], [b, c], [c, a]]) {
      const key = Math.min(from, to) * stride + Math.max(from, to);
      const direction = from < to ? 1 : -1;
      const previous = edges.get(key) ?? 0;
      if (previous === 0) edges.set(key, direction);
      else if (previous === -direction) edges.set(key, 2);
      else throw new DiagnosticError('diagnostic.printNonManifold');
    }
  }
  if ([...edges.values()].some(value => value !== 2)) throw new DiagnosticError('diagnostic.printOpenEdge');
}

function readSolid(solid: Manifold) {
  if (solid.isEmpty() || solid.status() !== 'NoError') throw new DiagnosticError('diagnostic.printInvalidSolid');
  const mesh = solid.getMesh64();
  const positions = new Float64Array(mesh.numVert * 3);
  for (let i = 0; i < mesh.numVert; i++) {
    positions.set(mesh.vertProperties.subarray(i * mesh.numProp, i * mesh.numProp + 3), i * 3);
  }
  const indices = mesh.triVerts.slice();
  const merge = new Map<number, number>();
  mesh.mergeFromVert.forEach((source, i) => merge.set(source, mesh.mergeToVert[i]));
  for (let i = 0; i < indices.length; i++) indices[i] = merge.get(indices[i]) ?? indices[i];
  validateMesh(positions, indices);
  return { mesh, positions, indices };
}

export async function buildPrintMesh(cells: readonly Cell[], profile: Profile, wasmUrl?: string, includeParts = false,
  features: readonly PrintFeature[] = [], includeVoxels = true, colorDepthLayers?: ColorDepthLayers): Promise<PrintMesh> {
  if (!cells.length) throw new DiagnosticError('diagnostic.printEmpty');
  if (features.length && (!profile.baseEnabled || profile.baseThickness <= 0)) {
    throw new DiagnosticError('diagnostic.printNeedsBase');
  }
  const { CrossSection, Manifold } = await loadGeometry(wasmUrl);
  const { pitch, layer } = profile;
  const baseHeight = profile.baseEnabled ? profile.baseThickness : 0;
  const extraDepth = includeParts && includeVoxels && colorDepthLayers ? (colorDepthLayers - 1) * layer : 0;
  const events = new Set([0]);
  let minX = Infinity;
  let minY = Infinity;
  for (const cell of cells) {
    minX = Math.min(minX, cell.x);
    minY = Math.min(minY, cell.y);
    let z = 0;
    for (const run of cell.runs) events.add(z += run.count);
  }
  const levels = [...events].sort((a, b) => a - b);
  const rows = new Map<number, Cell[]>();
  for (const cell of cells) {
    const row = rows.get(cell.y) ?? [];
    row.push(cell);
    rows.set(cell.y, row);
  }
  for (const row of rows.values()) row.sort((a, b) => a.x - b.x);
  const active = new Map<string, number>();
  for (const cell of cells) active.set(cellKey(cell.x, cell.y), height(cell.runs));
  const sections = new Set<CrossSection>();
  const bodies: Manifold[] = [];
  const colorsById = new Map<number, number>();
  // The base remains independently assignable even when the relief uses its exact color.
  const bodiesByMaterial = new Map<'base' | number, Manifold[]>();
  const baseColor = Number.parseInt(profile.baseColor.slice(1), 16);
  const depthSlabs: { start: number; end: number; interior: CrossSection }[] = [];
  const extensionsByColor = new Map<number, Manifold[]>();
  const origin: [number, number] = [minX * pitch, minY * pitch];
  let baseContours: Vec2[][] | undefined;
  const own = (section: CrossSection) => { sections.add(section); return section; };
  const release = (section: CrossSection) => { if (sections.delete(section)) section.delete(); };

  function offset(section: CrossSection, distance: number, join: 'Miter' | 'Round') {
    return own(section.offset(distance, join, 2, 24));
  }

  function rememberDepthSlab(section: CrossSection, start: number, end: number) {
    if (!extraDepth) return;
    const cutoff = end - extraDepth - layer;
    while (depthSlabs[0] && depthSlabs[0].end <= cutoff) release(depthSlabs.shift()!.interior);
    // Leave original material along the walls of the rounded relief, base, and cutouts.
    depthSlabs.push({ start, end, interior: offset(section, -Math.min(layer, pitch / 4), 'Miter') });
  }

  function extendTopColors(printable: CrossSection, start: number, caps: Map<Color, Vec2[][]>) {
    const bottom = start - extraDepth;
    for (const [color, polygons] of caps) {
      const rgb = Number.parseInt(color.slice(1), 16);
      const extensions = extensionsByColor.get(rgb) ?? [];
      extensionsByColor.set(rgb, extensions);
      const cap = own(new CrossSection(polygons));
      let footprint = own(cap.intersect(printable));
      release(cap);
      for (let i = depthSlabs.length - 1; i >= 0; i--) {
        const slab = depthSlabs[i];
        // Keep one layer of original material below each extension, including above pocket roofs.
        const top = Math.min(start, slab.end + layer);
        if (top <= bottom || footprint.isEmpty()) break;
        const inside = own(footprint.intersect(slab.interior));
        release(footprint);
        footprint = inside;
        const floor = Math.max(bottom, slab.start + layer);
        if (top - floor <= 1e-8 || footprint.isEmpty()) continue;
        const extrusion = footprint.extrude(top - floor);
        try { extensions.push(extrusion.translate(0, 0, floor)); }
        finally { extrusion.delete(); }
      }
      release(footprint);
    }
  }

  function readParts() {
    const parts: PrintPart[] = [];
    for (const [material, members] of bodiesByMaterial) {
      const part = Manifold.union(members);
      try {
        const cuts = [...extensionsByColor].flatMap(([ink, extensions]) => ink === material ? [] : extensions);
        const fills = material === 'base' ? [] : extensionsByColor.get(material) ?? [];
        const cut = cuts.length ? Manifold.difference([part, ...cuts]) : part;
        try {
          const filled = fills.length ? Manifold.union([cut, ...fills]) : cut;
          try {
            if (cut !== part && filled.status() === 'NoError' && filled.isEmpty()) continue;
            const { positions, indices } = readSolid(filled);
            if (material === 'base') parts.push({ kind: 'base', color: baseColor, positions, indices });
            else parts.push({ kind: 'voxels', color: material, positions, indices });
          } finally { if (filled !== cut) filled.delete(); }
        } finally { if (cut !== part) cut.delete(); }
      } finally { part.delete(); }
    }
    return parts;
  }

  function rounded(raw: CrossSection, outer: number, inner: number) {
    let section = own(raw.translate(0, 0));
    for (const [radius, close] of [[outer, false], [inner, true]] as const) {
      const r = Math.min(radius, pitch * 0.45);
      if (r <= 0) continue;
      const middle = offset(section, close ? r : -r, 'Miter');
      if (!middle.isEmpty()) {
        const next = offset(middle, close ? -r : r, 'Round');
        if (!next.isEmpty()) {
          release(section);
          section = next;
        } else release(next);
      }
      release(middle);
    }
    return section;
  }

  function addBody(section: CrossSection, start: number, end: number, color: Color | 'base') {
    if (section.isEmpty()) return;
    const extruded = section.extrude(end - start);
    try {
      const moved = extruded.translate(0, 0, start);
      try {
        const original = moved.asOriginal();
        bodies.push(original);
        const material = color === 'base' ? 'base' : Number.parseInt(color.slice(1), 16);
        colorsById.set(original.originalID(), material === 'base' ? baseColor : material);
        if (includeParts) {
          const part = bodiesByMaterial.get(material) ?? [];
          part.push(original);
          bodiesByMaterial.set(material, part);
        }
      } finally { moved.delete(); }
    } finally { extruded.delete(); }
  }

  function addBase(backing: CrossSection) {
    const pockets: { depth: number; section: CrossSection }[] = [];
    const openings: { id: string; section: CrossSection; cutThrough: KeychainCutThrough }[] = [];
    const frames: CrossSection[] = [];
    const baseOpenings: CrossSection[] = [];
    const reliefOpenings: CrossSection[] = [];
    const interior = features.some(feature => feature.kind === 'magnet') ? offset(backing, -0.001, 'Miter') : backing;
    let footprint = backing;
    let magnets = 0;
    for (const feature of features) {
      const { outer, hole } = featureOutlines(feature, origin);
      const outline = own(new CrossSection([outer]));
      if (feature.kind === 'magnet') {
        magnets++;
        if (feature.depth >= baseHeight) throw new PrintFeatureError('diagnostic.printMagnetDepth', feature.id, magnets);
        const outside = own(outline.subtract(interior));
        if (!outside.isEmpty()) throw new PrintFeatureError('diagnostic.printMagnetPlacement', feature.id, magnets);
        release(outside);
        pockets.push({ depth: feature.depth, section: outline });
      } else if (hole) {
        const opening = own(new CrossSection([hole]));
        const loop = own(outline.subtract(opening));
        const overlap = own(loop.intersect(backing));
        if (overlap.area() <= 1e-8) throw new PrintFeatureError('diagnostic.printLoopFrame', feature.id, openings.length + 1);
        const cutThrough = feature.shape === 'slot' ? 'none' : feature.cutThrough ?? 'none';
        openings.push({ id: feature.id, section: opening, cutThrough });
        frames.push(loop);
        if (cutThrough !== 'none') baseOpenings.push(opening);
        if (cutThrough === 'all') reliefOpenings.push(opening);
        release(overlap);
        release(outline);
      }
    }

    if (frames.length) {
      const frameFootprint = own(CrossSection.union(frames));
      footprint = own(backing.add(frameFootprint));
      for (const [index, { id, section, cutThrough }] of openings.entries()) {
        const obstruction = own(section.intersect(cutThrough === 'none' ? footprint : frameFootprint));
        if (obstruction.area() > 1e-8) {
          const key = cutThrough === 'none' ? 'diagnostic.printLoopBaseClearance' : 'diagnostic.printLoopClearance';
          throw new PrintFeatureError(key, id, index + 1);
        }
        release(obstruction);
      }
      if (baseOpenings.length) {
        const cuts = own(CrossSection.union(baseOpenings));
        const cutBacking = own(backing.subtract(cuts));
        release(footprint);
        footprint = own(cutBacking.add(frameFootprint));
        release(cutBacking);
        release(cuts);
      }
      release(frameFootprint);
      for (const frame of frames) release(frame);
    }
    let start = 0;
    const ends = [...new Set(pockets.map(pocket => pocket.depth))].sort((a, b) => a - b);
    for (const end of [...ends, baseHeight]) {
      let slab = footprint;
      for (const pocket of pockets) {
        if (pocket.depth < end) continue;
        const cut = own(slab.subtract(pocket.section));
        if (slab !== footprint) release(slab);
        slab = cut;
      }
      addBody(slab, start, end, 'base');
      rememberDepthSlab(slab, start, end);
      if (slab !== footprint) release(slab);
      start = end;
    }
    return includeVoxels && reliefOpenings.length ? own(CrossSection.union(reliefOpenings)) : undefined;
  }

  try {
    let lower: CrossSection | undefined;
    let reliefOpening: CrossSection | undefined;
    for (let slab = 0; slab + 1 < levels.length; slab++) {
      const z = levels[slab];
      const group = new Map<Color, Vec2[][]>();
      const caps = new Map<Color, Vec2[][]>();
      const all: Vec2[][] = [];
      for (const [y, row] of rows) {
        let runStart = 0;
        let runEnd = 0;
        let ink: Color | undefined;
        const addRun = () => {
          if (!ink) return;
          const polygon = rectangle(runStart - minX, y - minY, runEnd + 1 - minX, pitch);
          const polygons = group.get(ink) ?? [];
          polygons.push(polygon);
          group.set(ink, polygons);
          all.push(polygon);
        };
        for (const cell of row) {
          const color = colorAt(cell.runs, z);
          if (extraDepth && color && active.get(cellKey(cell.x, y)) === z + 1 && cell.runs.at(-1)?.count === 1) {
            const polygons = caps.get(color) ?? [];
            polygons.push(rectangle(cell.x - minX, y - minY, cell.x + 1 - minX, pitch));
            caps.set(color, polygons);
          }
          if (color && color === ink && cell.x === runEnd + 1) runEnd++;
          else {
            addRun();
            ink = color;
            runStart = runEnd = cell.x;
          }
        }
        addRun();
      }
      if (!all.length) break;
      const raw = own(new CrossSection(all));
      let section = rounded(raw, profile.reliefOuter, profile.reliefInner);
      if (lower) {
        const supported = own(section.intersect(lower));
        release(section);
        release(lower);
        section = supported;
      } else if (baseHeight > 0) {
        const border = offset(raw, profile.baseOffset, 'Miter');
        const roundedBase = rounded(border, profile.baseOuter, profile.baseInner);
        const supportedBase = own(roundedBase.add(section));
        baseContours = supportedBase.toPolygons();
        reliefOpening = addBase(supportedBase);
        release(supportedBase);
        release(roundedBase);
        release(border);
      }
      if (!includeVoxels) break;
      const start = baseHeight + z * layer;
      const end = baseHeight + levels[slab + 1] * layer;
      if (section.isEmpty()) throw new DiagnosticError('diagnostic.printRounding');
      // Keep layer support and rounding based on the original artwork.
      const printable = reliefOpening ? own(section.subtract(reliefOpening)) : section;
      if (caps.size) extendTopColors(printable, start, caps);
      rememberDepthSlab(printable, start, end);
      if (group.size === 1) addBody(printable, start, end, group.keys().next().value!);
      else {
        let extras = own(printable.subtract(raw));
        for (const [color, polygons] of group) {
          const footprint = own(new CrossSection(polygons));
          const clipped = own(printable.intersect(footprint));
          addBody(clipped, start, end, color);
          release(clipped);
          if (!extras.isEmpty()) {
            const expanded = offset(footprint, Math.min(profile.reliefInner, pitch * 0.45) + 1e-8, 'Miter');
            const assigned = own(extras.intersect(expanded));
            const remaining = own(extras.subtract(assigned));
            addBody(assigned, start, end, color);
            release(expanded);
            release(assigned);
            release(extras);
            extras = remaining;
          }
          release(footprint);
        }
        addBody(extras, start, end, group.keys().next().value!);
        release(extras);
      }
      if (printable !== section) release(printable);
      lower = section;
      release(raw);
    }

    // At sharp joins an alternating pair of occupied cells can share only a vertical edge.
    // Rounding can separate that edge, while a sharp mesh would be topologically ambiguous.
    if (includeVoxels && !profile.reliefOuter) {
      for (const { x, y } of cells) {
        for (const dx of [-1, 1]) {
          const h = Math.min(active.get(cellKey(x, y)) ?? 0, active.get(cellKey(x + dx, y + 1)) ?? 0);
          const bridge = Math.max(active.get(cellKey(x + dx, y)) ?? 0, active.get(cellKey(x, y + 1)) ?? 0);
          if (h > bridge) throw new DiagnosticError('diagnostic.printCorners', { x, y });
        }
      }
    }
    const solid = Manifold.union(bodies);
    try {
      const { mesh, positions, indices } = readSolid(solid);
      const colors = new Uint32Array(mesh.numTri);
      for (let i = 0; i < mesh.runOriginalID.length; i++) {
        const color = colorsById.get(mesh.runOriginalID[i]);
        if (color === undefined && mesh.runIndex[i] !== mesh.runIndex[i + 1]) throw new DiagnosticError('diagnostic.printFaceColor');
        colors.fill(color ?? 0, mesh.runIndex[i] / 3, mesh.runIndex[i + 1] / 3);
      }
      const { min, max } = solid.boundingBox();
      const parts = includeParts ? readParts() : undefined;
      return { positions, indices, colors, min, max, origin, triangleCount: colors.length, parts,
        backing: baseContours && { origin, contours: baseContours } };
    } finally { solid.delete(); }
  } finally {
    for (const section of sections) section.delete();
    for (const body of bodies) body.delete();
    for (const extensions of extensionsByColor.values()) for (const extension of extensions) extension.delete();
  }
}
