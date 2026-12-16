import { DiagnosticError } from './diagnostics.ts';
import { DEFAULT_KEYCHAIN, DEFAULT_MAGNET, readFeatures, readFeatureSettings,
  type FeatureTool, type KeychainSettings, type MagnetSettings, type PrintFeature } from './features.ts';

export type Color = `#${string}`;
export type PaletteEntry = { color: Color; name: string };
export type PaletteNames = Partial<Record<Color, string>>;
export type PaletteChange = {
  index: number;
  before?: PaletteEntry;
  after?: PaletteEntry;
  recolorsBase?: boolean;
};
type HistorySide = 'before' | 'after';
type PaletteReplay = (change: PaletteChange, side: HistorySide) => void;
export type DrawingTool = 'paint' | 'deposit' | 'erase' | 'crush' | 'fill' | 'pick';
export type SelectionTool = 'box-select' | 'lasso-select';
export type Tool = DrawingTool | SelectionTool | FeatureTool | 'cursor' | 'move';
export type Run = { count: number; color: Color };
export type Column = readonly Run[];
export type Cell = { x: number; y: number; runs: Column };
export type Point = { x: number; y: number; z: number };
export type VoxelSpan = Cell & { z: number };
export type Bounds = { minX: number; minY: number; maxX: number; maxY: number; height: number };
export type Profile = {
  name: string;
  pitch: number;
  layer: number;
  baseEnabled: boolean;
  baseThickness: number;
  baseOffset: number;
  baseColor: Color;
  baseOuter: number;
  baseInner: number;
  reliefOuter: number;
  reliefInner: number;
  colorMode: 'indexed' | 'rgb';
  magnetDefaults: MagnetSettings;
  keychainDefaults: KeychainSettings;
};
export type Project = {
  version: 1;
  name: string;
  cells: Cell[];
  profile: Profile;
  palette: Color[];
  paletteNames?: PaletteNames;
  features?: PrintFeature[];
};

export const DEFAULT_PROFILE: Profile = {
  name: 'Fridge magnet',
  pitch: 2.5,
  layer: 0.4,
  baseEnabled: true,
  baseThickness: 4,
  baseOffset: 2.5,
  baseColor: '#292631',
  baseOuter: 0.45,
  baseInner: 0.15,
  reliefOuter: 0.15,
  reliefInner: 0,
  colorMode: 'indexed',
  magnetDefaults: DEFAULT_MAGNET,
  keychainDefaults: DEFAULT_KEYCHAIN,
};
export const DEFAULT_PALETTE: Color[] = ['#197345', '#ffd24a', '#eb404b', '#292631', '#fff3d4'];
const defaultPaletteNames: PaletteNames = {
  '#197345': 'Pine Green', '#ffd24a': 'Gold', '#eb404b': 'Red', '#292631': 'Charcoal', '#fff3d4': 'Cream',
};

export function paletteEntries(colors: readonly Color[], names?: PaletteNames): PaletteEntry[] {
  const used = new Set(Object.values(names ?? {}));
  return colors.map((color, index) => {
    let name = names?.[color] ?? defaultPaletteNames[color];
    if (!name) {
      let number = index + 1;
      while (used.has(`Color ${number}`)) number++;
      name = `Color ${number}`;
      used.add(name);
    }
    return { color, name };
  });
}

export const CHUNK_SIZE = 24;
export const MAX_LAYER = 65535;
export const MAX_COORDINATE = 2 ** 31 - 1;
const EMPTY: Column = [];

export const cellKey = (x: number, y: number) => `${x},${y}`;
export const chunkKey = (x: number, y: number) => cellKey(Math.floor(x / CHUNK_SIZE), Math.floor(y / CHUNK_SIZE));
export const height = (runs: Column = EMPTY) => runs.reduce((total, run) => total + run.count, 0);

export function colorAt(runs: Column | undefined, z: number): Color | undefined {
  for (const run of runs ?? EMPTY) {
    if (z < run.count) return z >= 0 ? run.color : undefined;
    z -= run.count;
  }
}

function append(runs: Run[], count: number, color: Color) {
  if (!count) return;
  const last = runs.at(-1);
  if (last?.color === color) last.count += count;
  else runs.push({ count, color });
}

export function recolorColumn(runs: Column, from: Color, to?: Color): Column {
  if (from === to || !runs.some(run => run.color === from)) return runs;
  const result: Run[] = [];
  for (const { count, color } of runs) {
    const next = color === from ? to : color;
    if (next) append(result, count, next);
  }
  return result;
}

export function sliceColumn(runs: Column, start: number, end: number): Column {
  const result: Run[] = [];
  let z = 0;
  for (const run of runs) {
    const next = z + run.count;
    const count = Math.min(end, next) - Math.max(start, z);
    if (count > 0) append(result, count, run.color);
    if (next >= end) break;
    z = next;
  }
  return result;
}

function sameColumn(a: Column, b: Column) {
  return a.length === b.length && a.every((run, i) => run.count === b[i].count && run.color === b[i].color);
}

function joinColumns(...columns: Column[]): Run[] {
  const result: Run[] = [];
  for (const runs of columns) {
    for (const run of runs) append(result, run.count, run.color);
  }
  return result;
}

function validCoordinate(value: number) {
  return Number.isInteger(value) && Math.abs(value) <= MAX_COORDINATE;
}

function editRun(runs: Column, z: number, color?: Color): Column {
  const result: Run[] = [];
  for (const run of runs) {
    if (z >= 0 && z < run.count) {
      append(result, z, run.color);
      if (color) append(result, 1, color);
      append(result, run.count - z - 1, run.color);
    } else {
      append(result, run.count, run.color);
    }
    z -= run.count;
  }
  return result;
}

type Delta = { x: number; y: number; before: Column; after: Column };
type HistoryEntry = { columns: Delta[]; size: number; palette?: PaletteChange }
  | { id: string; before?: PrintFeature; after?: PrintFeature; size: 1 };

type HistoryStep = HistoryEntry & { previousId: number; nextId: number };

export class VoxelModel {
  private readonly chunks = new Map<string, Map<string, Cell>>();
  private readonly past: HistoryStep[] = [];
  private readonly future: HistoryStep[] = [];
  private historyId = 0;
  private nextHistoryId = 0;
  private readonly printFeatures = new Map<string, PrintFeature>();
  private readonly historyLimit: number;
  private swatches: readonly PaletteEntry[];
  private stroke?: Map<string, Delta>;
  private pastSize = 0;
  private boundsCache?: Bounds;
  private boundsDirty = false;
  revision = 0;

  constructor(cells: Iterable<Cell> = [], historyLimit = 1000, features: Iterable<PrintFeature> = [], palette: readonly PaletteEntry[] = []) {
    this.historyLimit = historyLimit;
    this.swatches = [...palette];
    for (const cell of cells) this.store(cell.x, cell.y, cell.runs);
    for (const feature of features) this.printFeatures.set(feature.id, feature);
  }

  get canUndo() { return this.past.length > 0; }
  /** Stable across undo/redo, unique even when a new edit replaces the redo branch. */
  get historyState() { return this.stroke?.size ? -this.revision : this.historyId; }
  get canRedo() { return this.future.length > 0; }
  get palette() { return this.swatches; }
  get chunkKeys() { return [...this.chunks.keys()]; }

  get(x: number, y: number): Column {
    return this.chunks.get(chunkKey(x, y))?.get(cellKey(x, y))?.runs ?? EMPTY;
  }

  pick({ x, y, z }: Point): Color | undefined { return colorAt(this.get(x, y), z); }

  chunk(key: string): Cell[] { return [...(this.chunks.get(key)?.values() ?? [])]; }
  cells(): Cell[] { return [...this.chunks.values()].flatMap(chunk => [...chunk.values()]); }
  features(): PrintFeature[] { return [...this.printFeatures.values()]; }

  /** Include the colors brought in by a paste or by switching to indexed mode. */
  includePaletteColors(colors: Iterable<Color>) {
    const allColors = new Set(this.swatches.map(entry => entry.color));
    for (const color of colors) allColors.add(color);
    if (allColors.size === this.swatches.length) return;
    this.swatches = paletteEntries([...allColors], Object.fromEntries(this.swatches.map(entry => [entry.color, entry.name])));
  }

  addPaletteColor({ color, name }: PaletteEntry) {
    if (this.swatches.some(entry => entry.color === color)) return;
    const index = this.swatches.length;
    const names = Object.fromEntries(this.swatches.map(entry => [entry.color, entry.name]));
    if (name.trim()) names[color] = name.trim();
    const after = paletteEntries([...this.swatches.map(entry => entry.color), color], names)[index];
    this.finish();
    this.commitPalette({ index, after }, []);
  }

  /** Edit a swatch and its voxel runs together. Omitting the replacement deletes that color. */
  editPaletteColor(color: Color, replacement?: PaletteEntry, baseColor?: Color) {
    const index = this.swatches.findIndex(entry => entry.color === color);
    if (index < 0) return;
    const before = this.swatches[index];
    if (replacement) {
      const nextColor = replacement.color;
      const name = replacement.name.trim();
      const duplicate = this.swatches.some(entry => entry.color !== color && entry.color === nextColor);
      if (!name || duplicate || (nextColor === color && name === before.name)) return;
      replacement = { color: nextColor, name };
    }
    this.finish();
    const change: PaletteChange = { index, before, after: replacement,
      recolorsBase: Boolean(replacement && replacement.color !== color && color === baseColor) };
    const chunks = new Set<string>();
    const columns: Delta[] = [];
    if (replacement?.color !== color) {
      for (const [key, chunk] of this.chunks) {
        for (const { x, y, runs } of chunk.values()) {
          const after = recolorColumn(runs, color, replacement?.color);
          if (after === runs) continue;
          columns.push({ x, y, before: runs, after });
          this.store(x, y, after);
          chunks.add(key);
        }
      }
    }
    this.commitPalette(change, columns);
    return { change, chunks };
  }

  private commitPalette(change: PaletteChange, columns: Delta[]) {
    this.storePalette(change, 'after');
    this.record({ columns, size: columns.length + 1, palette: change });
    this.revision++;
  }

  private storePalette(change: PaletteChange, side: HistorySide) {
    const swatches = this.swatches.filter(entry => entry.color !== change.before?.color && entry.color !== change.after?.color);
    const entry = change[side];
    if (entry) swatches.splice(change.index, 0, entry);
    this.swatches = swatches;
  }

  editFeature(id: string, after?: PrintFeature) {
    const before = this.printFeatures.get(id);
    if (JSON.stringify(before) === JSON.stringify(after)) return false;
    if (after && after.id !== id) throw new Error('The feature ID cannot change.');
    this.finish();
    this.storeFeature(id, after);
    this.record({ id, before, after, size: 1 });
    this.revision++;
    return true;
  }

  private storeFeature(id: string, feature?: PrintFeature) {
    if (feature) this.printFeatures.set(id, feature);
    else this.printFeatures.delete(id);
  }

  bounds(): Bounds | undefined {
    if (!this.boundsDirty) return this.boundsCache && { ...this.boundsCache };
    let bounds: Bounds | undefined;
    for (const chunk of this.chunks.values()) {
      for (const { x, y, runs } of chunk.values()) {
        bounds ??= { minX: x, minY: y, maxX: x, maxY: y, height: 0 };
        bounds.minX = Math.min(bounds.minX, x);
        bounds.minY = Math.min(bounds.minY, y);
        bounds.maxX = Math.max(bounds.maxX, x);
        bounds.maxY = Math.max(bounds.maxY, y);
        bounds.height = Math.max(bounds.height, height(runs));
      }
    }
    this.boundsCache = bounds;
    this.boundsDirty = false;
    return bounds && { ...bounds };
  }

  begin() { this.stroke ??= new Map(); }

  finish() {
    const changes = [...(this.stroke?.values() ?? [])];
    this.stroke = undefined;
    if (!changes.length) return false;
    this.record({ columns: changes, size: changes.length });
    return true;
  }

  private record(entry: HistoryEntry) {
    const previousId = this.historyId;
    this.historyId = ++this.nextHistoryId;
    this.past.push({ ...entry, previousId, nextId: this.historyId });
    this.pastSize += entry.size;
    this.future.length = 0;
    while (this.past.length > this.historyLimit || (this.pastSize > 120_000 && this.past.length > 1)) {
      this.pastSize -= this.past.shift()!.size;
    }
  }

  apply(tool: Exclude<DrawingTool, 'pick'>, target: Point, color: Color): Set<string> {
    const { x, y, z } = target;
    const changed = new Set<string>();
    if (![x, y].every(validCoordinate)
      || !Number.isInteger(z) || z < 0 || z >= MAX_LAYER) return changed;
    const runs = this.get(x, y);
    const current = colorAt(runs, z);
    switch (tool) {
      case 'deposit': {
        const top = height(runs);
        if (z < top) break;
        const next = runs.map(run => ({ ...run }));
        append(next, z - top + 1, color);
        this.change(x, y, next, changed);
        break;
      }
      case 'paint':
        if (current && current !== color) this.change(x, y, editRun(runs, z, color), changed);
        break;
      case 'erase':
        if (current) this.change(x, y, editRun(runs, z), changed);
        break;
      case 'crush':
        if (current) this.change(x, y, EMPTY, changed);
        break;
      case 'fill':
        if (current && current !== color) this.fill(target, current, color, changed);
        break;
    }
    if (changed.size) this.revision++;
    return changed;
  }

  /** Cut, move, or paste a selection in one history entry. An invalid edit leaves every column intact. */
  editSelection(spans: readonly VoxelSpan[], { remove, offset }: { remove: boolean; offset?: Point }): Set<string> | undefined {
    const columns = new Map<string, Cell>();
    if (remove) {
      for (const { x, y, z, runs } of spans) {
        const source = this.get(x, y);
        const end = z + height(runs);
        if (!sameColumn(sliceColumn(source, z, end), runs)) return;
        const remaining = joinColumns(sliceColumn(source, 0, z), sliceColumn(source, end, Infinity));
        columns.set(cellKey(x, y), { x, y, runs: remaining });
      }
    }
    if (offset) {
      for (const span of spans) {
        const x = span.x + offset.x;
        const y = span.y + offset.y;
        const z = span.z + offset.z;
        if (![x, y].every(validCoordinate) || !Number.isInteger(z) || z < 0 || !span.runs.length) return;
        const key = cellKey(x, y);
        const destination = columns.get(key)?.runs ?? this.get(x, y);
        const top = height(destination);
        if (Math.max(top, z) + height(span.runs) > MAX_LAYER) return;
        // Insert into occupied layers. Above the column, extend the first pasted color to meet it.
        let support: Column = EMPTY;
        if (z > top) support = [{ count: z - top, color: span.runs[0].color }];
        const runs = joinColumns(sliceColumn(destination, 0, z), support, span.runs, sliceColumn(destination, z, Infinity));
        columns.set(key, { x, y, runs });
      }
    }
    const changed = new Set<string>();
    this.finish();
    for (const { x, y, runs } of columns.values()) {
      if (!sameColumn(this.get(x, y), runs)) this.change(x, y, runs, changed);
    }
    this.finish();
    if (changed.size) this.revision++;
    return changed;
  }

  undo(onPalette?: PaletteReplay) { return this.replay(this.past, this.future, 'before', onPalette); }
  redo(onPalette?: PaletteReplay) { return this.replay(this.future, this.past, 'after', onPalette); }

  private fill({ x, y, z }: Point, from: Color, to: Color, changed: Set<string>) {
    const queue = [[x, y]];
    for (let cursor = 0; cursor < queue.length; cursor++) {
      const [cx, cy] = queue[cursor];
      const runs = this.get(cx, cy);
      if (colorAt(runs, z) !== from) continue;
      this.change(cx, cy, editRun(runs, z, to), changed);
      queue.push([cx - 1, cy], [cx + 1, cy], [cx, cy - 1], [cx, cy + 1]);
    }
  }

  private change(x: number, y: number, after: Column, changed: Set<string>) {
    this.begin();
    const key = cellKey(x, y);
    const before = this.stroke!.get(key)?.before ?? this.get(x, y);
    this.stroke!.set(key, { x, y, before, after });
    this.store(x, y, after);
    changed.add(chunkKey(x, y));
  }

  private store(x: number, y: number, runs: Column) {
    const key = chunkKey(x, y);
    const cell = cellKey(x, y);
    if (!this.boundsDirty) {
      const bounds = this.boundsCache;
      const previous = height(this.chunks.get(key)?.get(cell)?.runs);
      const next = height(runs);
      if ((!next && bounds && (x === bounds.minX || x === bounds.maxX || y === bounds.minY || y === bounds.maxY))
        || (bounds && previous === bounds.height && previous > next)) this.boundsDirty = true;
      else if (next) this.boundsCache = bounds ? {
        minX: Math.min(bounds.minX, x), minY: Math.min(bounds.minY, y),
        maxX: Math.max(bounds.maxX, x), maxY: Math.max(bounds.maxY, y), height: Math.max(bounds.height, next),
      } : { minX: x, minY: y, maxX: x, maxY: y, height: next };
    }
    if (runs.length) {
      let chunk = this.chunks.get(key);
      if (!chunk) this.chunks.set(key, chunk = new Map());
      chunk.set(cell, { x, y, runs });
    } else {
      const chunk = this.chunks.get(key);
      chunk?.delete(cell);
      if (!chunk?.size) this.chunks.delete(key);
    }
  }

  private replay(from: HistoryStep[], to: HistoryStep[], side: HistorySide, onPalette?: PaletteReplay) {
    this.finish();
    const changes = from.pop();
    const changed = new Set<string>();
    if (!changes) return changed;
    if ('columns' in changes) {
      for (const item of changes.columns) {
        this.store(item.x, item.y, item[side]);
        changed.add(chunkKey(item.x, item.y));
      }
      if (changes.palette) {
        this.storePalette(changes.palette, side);
        onPalette?.(changes.palette, side);
      }
    } else this.storeFeature(changes.id, changes[side]);
    to.push(changes);
    this.historyId = side === 'after' ? changes.nextId : changes.previousId;
    this.pastSize += changes.size * (side === 'after' ? 1 : -1);
    this.revision++;
    return changed;
  }
}

export function isColor(value: unknown): value is Color {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value);
}

export function writeProject(project: Project): Uint8Array<ArrayBuffer> {
  return new TextEncoder().encode(JSON.stringify(project));
}

export function readProfile(data: Partial<Profile>): Profile {
  const profile = { ...DEFAULT_PROFILE, ...data };
  const magnetDefaults = readFeatureSettings(profile.magnetDefaults);
  const keychainDefaults = readFeatureSettings(profile.keychainDefaults);
  const dimensions = ['pitch', 'layer', 'baseThickness', 'baseOffset', 'baseOuter', 'baseInner', 'reliefOuter', 'reliefInner'] as const;
  if (dimensions.some(key => !Number.isFinite(profile[key]) || profile[key] < 0 || profile[key] > 10000)
    || profile.pitch < 0.01 || profile.layer < 0.01 || (profile.baseEnabled && profile.baseThickness < 0.01)
    || !isColor(profile.baseColor) || !['indexed', 'rgb'].includes(profile.colorMode)
    || typeof profile.baseEnabled !== 'boolean' || typeof profile.name !== 'string'
    || magnetDefaults?.kind !== 'magnet' || keychainDefaults?.kind !== 'keychain') {
    throw new DiagnosticError('diagnostic.projectProfile');
  }
  profile.baseColor = profile.baseColor.toLowerCase() as Color;
  return { ...profile, magnetDefaults, keychainDefaults };
}

export function readProject(text: string): Project {
  const project = JSON.parse(text) as Project;
  if (!project || project.version !== 1 || typeof project.name !== 'string' || !Array.isArray(project.cells)
    || !Array.isArray(project.palette) || !project.palette.every(isColor) || !project.profile) {
    throw new DiagnosticError('diagnostic.projectInvalid');
  }
  const profile = readProfile(project.profile);
  const features = project.features === undefined ? undefined : readFeatures(project.features);
  const palette = [...new Set(project.palette.map(color => color.toLowerCase() as Color))];
  let paletteNames: PaletteNames | undefined;
  if (project.paletteNames !== undefined) {
    const invalid = () => new DiagnosticError('diagnostic.projectPalette');
    if (!project.paletteNames || typeof project.paletteNames !== 'object' || Array.isArray(project.paletteNames)) throw invalid();
    const colors = new Set(palette);
    paletteNames = {};
    for (const [key, name] of Object.entries(project.paletteNames)) {
      if (!isColor(key) || typeof name !== 'string' || !name.trim()) throw invalid();
      const color = key.toLowerCase() as Color;
      if (colors.has(color)) paletteNames[color] = name.trim();
    }
  }
  const keys = new Set<string>();
  const cells = project.cells.map(cell => {
    if (!cell || ![cell.x, cell.y].every(value => Number.isInteger(value) && Math.abs(value) <= MAX_COORDINATE)
      || !Array.isArray(cell.runs) || !cell.runs.length) throw new DiagnosticError('diagnostic.projectColumn');
    const key = cellKey(cell.x, cell.y);
    if (keys.has(key)) throw new DiagnosticError('diagnostic.projectDuplicateColumn');
    keys.add(key);
    const runs: Run[] = [];
    for (const run of cell.runs) {
      if (!run || !Number.isSafeInteger(run.count) || run.count < 1 || !isColor(run.color)) {
        throw new DiagnosticError('diagnostic.projectRun');
      }
      append(runs, run.count, run.color.toLowerCase() as Color);
    }
    if (height(runs) > MAX_LAYER) throw new DiagnosticError('diagnostic.projectColumnHeight');
    return { x: cell.x, y: cell.y, runs };
  });
  return { ...project, cells, profile, palette, ...(paletteNames && { paletteNames }), ...(features && { features }) };
}

export function exampleProject(): Project {
  const [green, gold, red, , cream] = DEFAULT_PALETTE;
  const cells = new Map<string, Cell>();
  const add = (x: number, y: number, runs: Column) => cells.set(cellKey(x, y), { x, y, runs });
  for (const [bottom, half] of [[-8, 8], [-3, 6], [2, 4], [6, 2]]) {
    for (let row = 0; row <= 5; row++) {
      for (let x = -(half - Math.floor(row * 0.85)); x <= half - Math.floor(row * 0.85); x++) {
        add(x, bottom + row, [{ color: green, count: 2 }]);
      }
    }
  }
  for (let y = -11; y < -8; y++) for (let x = -1; x <= 1; x++) add(x, y, [{ color: green, count: 2 }]);
  add(0, 10, [{ color: green, count: 2 }]);
  for (const [y, xs] of [[11, [-1, 0, 1]], [12, [-2, -1, 0, 1, 2]], [13, [-1, 0, 1]], [14, [0]]] as const) {
    for (const x of xs) add(x, y, [{ color: gold, count: 3 }]);
  }
  for (const [x, y, color] of [[-5, -6, red], [2, -6, gold], [5, -4, red], [-2, -2, cream], [1, 1, red], [-3, 2, gold], [0, 6, gold]] as const) {
    for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) {
      if (cells.has(cellKey(x + dx, y + dy))) add(x + dx, y + dy, [{ color: green, count: 2 }, { color, count: 2 }]);
    }
  }
  return { version: 1, name: 'Holiday tree', profile: { ...DEFAULT_PROFILE }, palette: [...DEFAULT_PALETTE], cells: [...cells.values()] };
}
