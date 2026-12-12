import { useEffect, useLayoutEffect, useRef, useState, type ChangeEvent } from 'react';
import { isTauri } from '@tauri-apps/api/core';
import { applyAppearance, loadAppearance, resolveMode, saveAppearance, systemDark, type Appearance } from './appearance.ts';
import { Notice } from './components/Notice.tsx';
import {
  DEFAULT_PALETTE, DEFAULT_PROFILE, exampleProject, height, paletteEntries, readProject, writeProject, VoxelModel, cellKey,
  type Color, type PaletteChange, type PaletteEntry, type Profile, type Project, type Tool, type VoxelSpan,
} from './core/model.ts';
import { isSelectionTool } from './core/selection.ts';
import { isFeatureTool } from './core/features.ts';
import type { DisplayMesh } from './core/edit-mesh.ts';
import { listExportFeatures, type ExportOptions } from './exporters/export.ts';
import { IMAGE_FORMATS, inspectImageMap, type ImageFormat } from './exporters/image.ts';
import type { BackingOutline, PrintMesh } from './core/print.ts';
import { openNativeProject, saveBytes } from './files.ts';
import { PrintPanel } from './panels/PrintPanel.tsx';
import { FeaturePanel } from './panels/FeaturePanel.tsx';
import { Panel } from './components/Panel.tsx';
import type { ProfileChange } from './panels/ProfileForm.tsx';
import { ReferenceImageControls } from './panels/ReferenceImageControls.tsx';
import { SelectionActions, SelectionOptions } from './panels/SelectionPanel.tsx';
import { ToolDock, toolForKey } from './panels/ToolDock.tsx';
import { TopBar } from './panels/TopBar.tsx';
import { ViewControls } from './panels/ViewControls.tsx';
import { Workspace } from './panels/Workspace.tsx';
import { readReferenceImage, type ReferenceImage } from './referenceImage.ts';
import { ThemeContext } from './ThemeContext.ts';
import { useVoxelSelection } from './useVoxelSelection.ts';
import { usePrintFeatures } from './usePrintFeatures.ts';
import type { CameraMode, Target } from './Viewport.tsx';
import type { EditReply, EditRequest } from './workers/edit.worker.ts';
import type { PrintReply, PrintRequest } from './workers/print.worker.ts';

const emptyMeshes = new Map<string, DisplayMesh>();

function updateChunks(prev: Map<string, DisplayMesh>, result: [string, DisplayMesh][], reset: boolean) {
  if (!result.length && !reset) return prev;
  const next = reset ? new Map<string, DisplayMesh>() : new Map(prev);
  for (const [key, mesh] of result) {
    if (mesh.positions.length) next.set(key, mesh);
    else next.delete(key);
  }
  return next;
}

function safeName(name: string) { return name.replace(/[<>:"/\\|?*\u0000-\u001f]/g, '-').trim() || 'Edigraph'; }

/** Follows the saved theme and, in System mode, the operating system's color scheme. */
function useAppearance() {
  const [appearance, setAppearance] = useState(loadAppearance);
  const [prefersDark, setPrefersDark] = useState(systemDark);
  useEffect(() => {
    const query = matchMedia('(prefers-color-scheme: dark)');
    const change = () => setPrefersDark(query.matches);
    query.addEventListener('change', change);
    return () => query.removeEventListener('change', change);
  }, []);
  // Layout effect: the root attributes must change before the viewports reread their color tokens.
  useLayoutEffect(() => {
    applyAppearance(appearance, prefersDark);
    saveAppearance(appearance);
  }, [appearance, prefersDark]);
  return [appearance, setAppearance, `${appearance.theme}-${resolveMode(appearance.mode, prefersDark)}`] as const;
}

export function App() {
  const [initial] = useState(exampleProject);
  const [initialModel] = useState(() => new VoxelModel(initial.cells, undefined, initial.features, paletteEntries(initial.palette, initial.paletteNames)));
  const model = useRef(initialModel);
  const swatches = model.current.palette;
  const generation = useRef(0);
  const [appearance, setAppearance, appearanceKey] = useAppearance();
  const [revision, setRevision] = useState(0);
  const [voxelRevision, setVoxelRevision] = useState(0);
  const [, refreshHistory] = useState(0);
  const [bounds, setBounds] = useState(() => model.current.bounds());
  const [profile, setProfile] = useState(initial.profile);
  const [name, setName] = useState(initial.name);
  const [slots, setSlots] = useState<[Color, Color]>([initial.palette[0], initial.palette[1]]);
  const [tool, setTool] = useState<Tool>('deposit');
  const [mode, setMode] = useState<CameraMode>('isometric');
  const [activeLayer, setActiveLayer] = useState<number | null>(null);
  const [grid, setGrid] = useState(true);
  const [orbitTool, setOrbitTool] = useState(false);
  const [reference, setReference] = useState<ReferenceImage>();
  const [editingReference, setEditingReference] = useState(false);
  const [fit, setFit] = useState(0);
  const [printFit, setPrintFit] = useState(0);
  const [full, setFull] = useState(emptyMeshes);
  const [sliced, setSliced] = useState(emptyMeshes);
  const [print, setPrint] = useState<{ key: string; mesh?: PrintMesh; error?: string }>();
  const [backing, setBacking] = useState<{ key: string; outline: BackingOutline }>();
  const [status, setStatus] = useState('');
  const [exporting, setExporting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const referenceRequest = useRef(0);
  const editWorker = useRef<Worker | null>(null);
  const printWorker = useRef<Worker | null>(null);
  const editFrame = useRef(0);
  const editQueue = useRef(new Set<string>());
  const stroke = useRef(new Set<string>());
  const lastStroke = useRef<Target | undefined>(undefined);
  const ticket = useRef(0);
  const pendingExport = useRef<{ id: number; filename: string; mime: string } | null>(null);
  const { name: _profileName, colorMode: _colorMode, ...geometryProfile } = profile;
  const buildKey = `${generation.current}:${revision}:${JSON.stringify(geometryProfile)}`;
  const backingKey = JSON.stringify([generation.current, voxelRevision, profile.pitch, profile.baseOffset,
    profile.baseOuter, profile.baseInner, profile.reliefOuter, profile.reliefInner]);
  // Saved state: the document is clean while it matches what was last saved or loaded.
  const documentKey = JSON.stringify([buildKey, name, profile.name, profile.colorMode, swatches]);
  const [savedKey, setSavedKey] = useState(documentKey);
  const markClean = useRef(false);
  useEffect(() => {
    if (!markClean.current) return;
    markClean.current = false;
    setSavedKey(documentKey);
  });
  const settings = useRef({ profile, activeLayer, buildKey, backingKey });
  settings.current = { profile, activeLayer, buildKey, backingKey };

  function sendMeshes(keys: Iterable<string>, reset = false) {
    const current = settings.current;
    const request: EditRequest = { generation: generation.current, reset,
      chunks: [...keys].map(key => [key, model.current.chunk(key)]), pitch: current.profile.pitch,
      layer: current.profile.layer, limit: current.activeLayer };
    editWorker.current?.postMessage(request);
  }
  function patchMeshes(changed: Set<string>) {
    if (!changed.size) return;
    changed.forEach(key => editQueue.current.add(key));
    setBounds(model.current.bounds());
    setRevision(value => value + 1);
    setVoxelRevision(value => value + 1);
    if (!editFrame.current) editFrame.current = requestAnimationFrame(() => {
      editFrame.current = 0;
      sendMeshes(editQueue.current);
      editQueue.current.clear();
    });
  }

  const selection = useVoxelSelection({
    model: model.current, tool,
    onMove: () => { setTool('move'); setOrbitTool(false); setEditingReference(false); },
    onEdit: (chunks, placed) => {
      patchMeshes(chunks);
      if (placed && activeLayer !== null) {
        let visible = activeLayer;
        for (const span of placed) visible = Math.max(visible, span.z + height(span.runs));
        if (visible !== activeLayer) setActiveLayer(visible);
      }
    },
    onPaste: (spans: readonly VoxelSpan[]) => {
      if (profile.colorMode !== 'indexed') return;
      const colors = new Set<Color>();
      for (const { runs } of spans) for (const run of runs) colors.add(run.color);
      model.current.includePaletteColors(colors);
    },
    onError: setStatus,
  });
  const attachments = usePrintFeatures({
    model: model.current, tool, profile, bounds, onEdit: () => setRevision(value => value + 1),
  });

  useEffect(() => {
    const edit = new Worker(new URL('./workers/edit.worker.ts', import.meta.url), { type: 'module' });
    const printer = new Worker(new URL('./workers/print.worker.ts', import.meta.url), { type: 'module' });
    editWorker.current = edit;
    printWorker.current = printer;
    edit.onmessage = ({ data }: MessageEvent<EditReply>) => {
      if (generation.current !== data.generation) return;
      setFull(previous => updateChunks(previous, data.full, data.reset));
      setSliced(previous => updateChunks(previous, data.sliced, data.reset));
    };
    edit.onerror = () => setStatus('The editing preview worker stopped.');
    printer.onerror = () => {
      if (pendingExport.current) setStatus('The export worker stopped.');
      pendingExport.current = null;
      setExporting(false);
      setPrint({ key: settings.current.buildKey, error: 'The print preview worker stopped.' });
    };
    printer.onmessage = async ({ data }: MessageEvent<PrintReply>) => {
      if (data.kind === 'preview') {
        if (settings.current.buildKey === data.key) {
          setPrint(data);
          if (data.mesh?.backing) setBacking({ key: settings.current.backingKey, outline: data.mesh.backing });
        }
        return;
      }
      const request = pendingExport.current;
      if (request?.id !== data.ticket) return;
      pendingExport.current = null;
      try {
        if (data.error || !data.bytes) throw new Error(data.error ?? 'Export failed.');
        if (await saveBytes(data.bytes, request.filename, request.mime)) setStatus(`Exported ${request.filename}`);
      } catch (error) {
        setStatus(error instanceof Error ? error.message : String(error));
      } finally { setExporting(false); }
    };
    sendMeshes(model.current.chunkKeys, true);
    return () => {
      cancelAnimationFrame(editFrame.current);
      editFrame.current = 0;
      edit.terminate();
      printer.terminate();
      editWorker.current = null;
      printWorker.current = null;
    };
  }, []);

  useEffect(() => { sendMeshes([]); }, [profile.pitch, profile.layer, activeLayer]);

  useEffect(() => {
    if (!bounds) return;
    const handle = window.setTimeout(() => {
      const request: PrintRequest = { kind: 'preview', key: buildKey, cells: model.current.cells(), profile, features: model.current.features() };
      printWorker.current?.postMessage(request);
    }, 140);
    return () => window.clearTimeout(handle);
  }, [buildKey]);

  function replaceProject(project: Project) {
    selection.clear();
    attachments.reset();
    removeReference();
    generation.current++;
    cancelAnimationFrame(editFrame.current);
    editFrame.current = 0;
    editQueue.current.clear();
    model.current = new VoxelModel(project.cells, undefined, project.features, paletteEntries(project.palette, project.paletteNames));
    setName(project.name);
    setProfile(project.profile);
    setSlots([project.palette[0] ?? DEFAULT_PALETTE[0], project.palette[1] ?? DEFAULT_PALETTE[1]]);
    setActiveLayer(null);
    setBounds(model.current.bounds());
    setFull(emptyMeshes);
    setSliced(emptyMeshes);
    setPrint(undefined);
    setBacking(undefined);
    setRevision(value => value + 1);
    setFit(value => value + 1);
    setPrintFit(value => value + 1);
    setStatus('');
    settings.current = { ...settings.current, profile: project.profile, activeLayer: null };
    markClean.current = true;
    sendMeshes(model.current.chunkKeys, true);
  }

  function setSlot(index: number, color: Color) {
    setSlots(previous => index === 0 ? [color, previous[1]] : [previous[0], color]);
  }
  function chooseTool(next: Tool) {
    if (isSelectionTool(next)) selection.leaveMove();
    else if (next !== 'move') selection.clear();
    if (next !== tool) attachments.reset();
    setTool(next);
    setOrbitTool(false);
    setEditingReference(false);
  }

  function applyStroke(phase: 'start' | 'move' | 'finish', target?: Target, alternate = false) {
    const current = model.current;
    if (phase === 'finish') {
      if (current.finish()) refreshHistory(value => value + 1);
      lastStroke.current = undefined;
      return;
    }
    if (isSelectionTool(tool) || isFeatureTool(tool) || tool === 'move' || tool === 'cursor') return;
    if (phase === 'start') {
      stroke.current.clear();
      lastStroke.current = undefined;
      current.begin();
    }
    if (!target) { lastStroke.current = undefined; return; }
    const slot = alternate ? 1 : 0;
    if (tool === 'pick') {
      const color = current.pick(target);
      if (color) setSlot(slot, color);
      return;
    }
    const changed = new Set<string>();
    const apply = (point: Target) => {
      if (!point.occupied && tool !== 'deposit') return;
      const key = cellKey(point.x, point.y);
      if (stroke.current.has(key)) return;
      stroke.current.add(key);
      const z = point.z + (tool === 'deposit' && point.occupied ? 1 : 0);
      current.apply(tool, { ...point, z }, slots[slot]).forEach(chunk => changed.add(chunk));
    };
    const previous = lastStroke.current;
    if (previous && tool !== 'fill' && (mode === 'flat' || activeLayer !== null)) {
      const dx = target.x - previous.x;
      const dy = target.y - previous.y;
      const steps = Math.max(Math.abs(dx), Math.abs(dy));
      for (let i = 1; i < steps && steps <= 8192; i++) {
        const x = previous.x + Math.round(dx * i / steps);
        const y = previous.y + Math.round(dy * i / steps);
        const count = height(current.get(x, y));
        const z = activeLayer === null ? Math.max(0, count - 1) : activeLayer - 1;
        apply({ x, y, z, occupied: count > z });
      }
    }
    apply(target);
    lastStroke.current = target;
    patchMeshes(changed);
  }

  const adjustProfile: ProfileChange = (field, value) => {
    if (field === 'colorMode' && value === 'indexed') {
      const colors = model.current.cells().flatMap(cell => cell.runs.map(run => run.color));
      model.current.includePaletteColors([...slots, ...colors]);
    }
    setProfile(previous => previous[field] === value ? previous : { ...previous, [field]: value });
  };
  function addColor(entry: PaletteEntry) {
    model.current.addPaletteColor(entry);
    setSlot(0, entry.color);
  }
  function syncPaletteChange(change: PaletteChange, side: 'before' | 'after') {
    refreshHistory(value => value + 1);
    const from = change[side === 'after' ? 'before' : 'after']?.color;
    const to = change[side]?.color;
    if (!from || from === to) return;
    const fallback = to ?? model.current.palette[0]?.color ?? DEFAULT_PALETTE.find(color => color !== from)!;
    const replace = (value: Color) => value === from ? fallback : value;
    setSlots(([left, right]) => [replace(left), replace(right)]);
    if (to && change.recolorsBase) setProfile(previous => ({ ...previous, baseColor: to }));
  }
  function editColor(from: Color, entry?: PaletteEntry) {
    const edited = model.current.editPaletteColor(from, entry, profile.baseColor);
    if (!edited) return;
    syncPaletteChange(edited.change, 'after');
    if (edited.chunks.size) {
      if (entry) selection.recolor(from, entry.color);
      else selection.clear();
      patchMeshes(edited.chunks);
    }
  }
  function swapColors() { setSlots(previous => [previous[1], previous[0]]); }
  function undo() {
    if (selection.pasting) { selection.cancel(); return; }
    selection.clear();
    replayHistory('undo');
  }
  function redo() {
    selection.clear();
    replayHistory('redo');
  }
  function replayHistory(action: 'undo' | 'redo') {
    const current = model.current;
    const before = current.revision;
    let paletteChanged = false;
    const chunks = current[action]((change, side) => {
      paletteChanged = true;
      syncPaletteChange(change, side);
    });
    if (chunks.size) patchMeshes(chunks);
    else if (!paletteChanged && current.revision !== before) setRevision(value => value + 1);
  }
  function newProject() {
    replaceProject({ version: 1, name: 'Untitled', cells: [], profile: { ...DEFAULT_PROFILE }, palette: [...DEFAULT_PALETTE] });
  }
  async function saveProject() {
    const features = model.current.features();
    const project: Project = { version: 1, name, profile, cells: model.current.cells(),
      palette: swatches.map(entry => entry.color), paletteNames: Object.fromEntries(swatches.map(entry => [entry.color, entry.name])),
      ...(features.length && { features }) };
    const key = documentKey;
    try {
      if (await saveBytes(writeProject(project), `${safeName(name)}.edigraph`, 'application/json')) {
        setSavedKey(key);
        setStatus('Project saved');
      }
    } catch (error) { setStatus(error instanceof Error ? error.message : String(error)); }
  }
  async function loadProject() {
    if (!isTauri()) { fileInput.current?.click(); return; }
    try {
      const text = await openNativeProject();
      if (text !== null) replaceProject(readProject(text));
    } catch (error) { setStatus(error instanceof Error ? error.message : 'Could not open the project.'); }
  }
  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try { replaceProject(readProject(await file.text())); }
    catch (error) { setStatus(error instanceof Error ? error.message : 'Could not open the project.'); }
  }
  async function loadReference(file: File) {
    const request = ++referenceRequest.current;
    try {
      const next = await readReferenceImage(file, bounds, profile.pitch);
      if (request !== referenceRequest.current) return;
      setReference(next);
      setEditingReference(false);
      setFit(value => value + 1);
    } catch {
      if (request === referenceRequest.current) setStatus(`Could not open reference image “${file.name}”.`);
    }
  }
  function removeReference() {
    referenceRequest.current++;
    setReference(undefined);
    setEditingReference(false);
  }
  function exportFile(options: ExportOptions | ImageFormat) {
    if (!bounds || !printWorker.current || pendingExport.current || exporting) return;
    setExporting(true);
    const id = ++ticket.current;
    const cells = model.current.cells();
    if (typeof options === 'string') {
      const { map, extension, mime } = IMAGE_FORMATS[options];
      pendingExport.current = { id, filename: `${safeName(name)}-${map}.${extension}`, mime };
      const request: PrintRequest = { kind: 'image-export', format: options, cells, ticket: id, palette: swatches };
      printWorker.current.postMessage(request);
      return;
    }
    const { format } = options;
    let suffix = `.${format}`;
    if (format === '3mf' && options.profile && options.profile !== 'basic') suffix = `-${options.profile}.3mf`;
    pendingExport.current = { id, filename: `${safeName(name)}${suffix}`, mime: format === 'stl' ? 'model/stl' : 'model/3mf' };
    const request: PrintRequest = { kind: 'export', key: buildKey, cells, profile,
      features: model.current.features(), options, title: name, ticket: id, palette: swatches };
    printWorker.current.postMessage(request);
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented) return;
      if (event.target instanceof HTMLElement && (event.target.matches('input,select,textarea') || event.target.isContentEditable)) return;
      const key = event.key.toLowerCase();
      if (event.ctrlKey || event.metaKey) {
        if (key === 'z' || key === 'y') {
          event.preventDefault();
          if (event.shiftKey || key === 'y') redo();
          else undo();
        }
        if (key === 's') { event.preventDefault(); void saveProject(); }
        if (key === 'o') { event.preventDefault(); void loadProject(); }
        if ((key === 'c' || key === 'x') && selection.count && !selection.pasting) {
          event.preventDefault();
          selection.copy(key === 'x');
        }
        if (key === 'v' && selection.canPaste) {
          event.preventDefault();
          if (!event.repeat) selection.paste();
        }
      } else if (!event.altKey) {
        if (key === 'escape' && editingReference) {
          setEditingReference(false);
          return;
        }
        if (key === 'escape') {
          selection.cancel();
          attachments.reset();
        }
        if (key === 'delete' && attachments.selected) {
          event.preventDefault();
          attachments.remove();
        }
        if (key === 'enter' && selection.pasting) {
          event.preventDefault();
          if (!event.repeat) selection.place();
        }
        if (selection.count && (key === 'pageup' || key === 'pagedown')) {
          event.preventDefault();
          selection.shiftLayer(key === 'pageup' ? 1 : -1);
        }
        const next = toolForKey(key);
        if (next) chooseTool(next);
        if (key === 'x') swapColors();
        if (key === 'g') setGrid(value => !value);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  let exact: PrintMesh | undefined;
  let printError: string | undefined;
  if (print?.key === buildKey) {
    exact = print.mesh;
    printError = print.error;
  }
  const scene = { model: model.current, bounds, profile, tool, appearance: appearanceKey };
  const viewControls = <ViewControls activeLayer={activeLayer} modelHeight={bounds?.height ?? 1} onActiveLayer={setActiveLayer}
    mode={mode} onMode={next => { setMode(next); setOrbitTool(false); }} />;
  let dockOptions = null;
  let workspaceOptions = null;
  let featurePanel = null;
  if (isFeatureTool(tool)) {
    featurePanel = <FeaturePanel tool={tool} features={attachments.features} selected={attachments.selected}
      placing={attachments.placing} available={attachments.available} unavailableHint={attachments.unavailableHint}
      rotationPreview={attachments.rotationPreview}
      onAdd={() => { setOrbitTool(false); setEditingReference(false); attachments.add(); }}
      onSelect={attachments.select} onChange={attachments.change} onDelete={attachments.remove}
      onCenter={attachments.center} onPreview={attachments.preview} />;
  }
  if (isSelectionTool(tool) && !orbitTool) {
    const options = <SelectionOptions depth={selection.depth} onChange={selection.setDepth} />;
    if (appearance.theme === 'arcade') dockOptions = <Panel className="selection-panel" title="Selection">{options}</Panel>;
    else workspaceOptions = options;
  }
  const selectionActions = <SelectionActions selection={selection} moving={tool === 'move' && !orbitTool} onMove={() => chooseTool('move')} />;
  const referenceControls = <ReferenceImageControls reference={reference} editing={editingReference}
    onToggleEdit={() => { setEditingReference(value => !value); setOrbitTool(false); }}
    onLoad={file => void loadReference(file)}
    onAdjust={settings => setReference(value => value && { ...value, ...settings })} onRemove={removeReference} />;

  return <ThemeContext.Provider value={appearance.theme}><main className="app"
    onDragOver={event => {
      if (event.defaultPrevented || !event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'none';
    }}
    onDrop={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}>
    <TopBar name={name} onRename={setName} saved={savedKey === documentKey}
      onNew={newProject} onOpen={() => void loadProject()} onSave={() => void saveProject()}
      canUndo={model.current.canUndo || selection.pasting} canRedo={model.current.canRedo} onUndo={undo} onRedo={redo}
      exportMenu={{
        features: listExportFeatures(Boolean(bounds), profile, model.current.features()), exporting, onExport: exportFile,
        inspectImage: () => ({ info: inspectImageMap(model.current.cells()), indexed: profile.colorMode === 'indexed' }),
      }}
      appearance={appearance} onAppearance={setAppearance} viewControls={viewControls} />
    <input ref={fileInput} type="file" accept=".edigraph,.json" hidden onChange={readFile} />
    <ToolDock tool={tool} orbitTool={orbitTool} onTool={chooseTool} options={dockOptions} palette={{
      colorMode: profile.colorMode, palette: swatches, slots, onSlot: setSlot, onSwap: swapColors,
      onAddColor: addColor, onEditColor: editColor, onDeleteColor: editColor,
    }} />
    <Workspace scene={scene} name={name} full={full} sliced={sliced} mode={mode} activeLayer={activeLayer}
      grid={grid} onGrid={() => setGrid(value => !value)} orbitTool={orbitTool}
      onOrbitTool={() => { setOrbitTool(value => !value); setEditingReference(false); }}
      fit={fit} onFit={() => setFit(value => value + 1)} onStroke={applyStroke} onSelectionStroke={selection.onStroke}
      selection={selection.overlay} selectionOptions={workspaceOptions} selectionActions={selectionActions}
      featureEditing={attachments.editing} featurePanel={featurePanel}
      backing={attachments.editing && bounds && profile.baseEnabled && backing?.key === backingKey ? backing.outline : undefined}
      reference={reference} editingReference={editingReference} referenceControls={referenceControls}
      onLoadReference={file => void loadReference(file)}
      onReferenceTransform={rect => setReference(value => {
        if (value && value.image === reference?.image) return { ...value, ...rect };
        return value;
      })}
      tool={tool} slots={slots} viewControls={viewControls} />
    <PrintPanel scene={scene} chunks={full} exact={exact} error={printError} fit={printFit}
      onResetCamera={() => setPrintFit(value => value + 1)} onProfile={adjustProfile} />
    <Notice message={status} onDismiss={() => setStatus('')} />
  </main></ThemeContext.Provider>;
}
