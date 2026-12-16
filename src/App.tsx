import { useLanguage } from './i18n/LanguageProvider.tsx';
import { message, describeError, renderMessage, type UiMessage } from './i18n/messages.ts';
import { useEffect, useEffectEvent, useLayoutEffect, useRef, useState, type ChangeEvent } from 'react';
import { flushSync } from 'react-dom';
import { isTauri } from '@tauri-apps/api/core';
import { getCurrentWindow } from '@tauri-apps/api/window';
import { applyAppearance, completeWelcome, hasCompletedWelcome, loadAppearance, resolveMode, saveAppearance, systemDark,
  type Appearance } from './appearance.ts';
import { Notice } from './components/Notice.tsx';
import {
  DEFAULT_PALETTE, height, paletteEntries, readProject, writeProject, VoxelModel, cellKey,
  type Color, type PaletteChange, type PaletteEntry, type Profile, type Project, type Tool, type VoxelSpan,
} from './core/model.ts';
import { blankProject } from './core/example-projects.ts';
import { isSelectionTool } from './core/selection.ts';
import { isFeatureTool } from './core/features.ts';
import type { DisplayMesh } from './core/edit-mesh.ts';
import { listExportFeatures, type ExportOptions } from './exporters/export.ts';
import { IMAGE_FORMATS, inspectImageMap, type DesktopImageFormat } from './exporters/image.ts';
import type { BackingOutline, PrintMesh } from './core/print.ts';
import { canPickProject, openProject, readBrowserProject, readDesktopProject, saveBytes, saveProjectFile, type ProjectFile } from './files.ts';
import type { PrintJob, PrintResult } from './mcp-desktop.ts';
import { projectFromModel } from './mcp-project.ts';
import { PrintPanel } from './panels/PrintPanel.tsx';
import { FeatureProperties } from './panels/FeatureProperties.tsx';
import { Panel } from './components/Panel.tsx';
import type { ProfileChange } from './panels/ProfileForm.tsx';
import { ReferenceImageControls } from './panels/ReferenceImageControls.tsx';
import { SelectionActions, SelectionOptions } from './panels/SelectionPanel.tsx';
import { ToolDock, toolForKey } from './panels/ToolDock.tsx';
import { TopBar } from './panels/TopBar.tsx';
import { ModelPicker } from './panels/ModelPicker.tsx';
import { UnsavedProjectDialog } from './panels/UnsavedProjectDialog.tsx';
import { ProjectChoiceDialog, type ProjectChoice } from './panels/ProjectChoiceDialog.tsx';
import type { SaveState } from './panels/SaveMenu.tsx';
import { WelcomeDialog } from './panels/WelcomeDialog.tsx';
import { ViewControls } from './panels/ViewControls.tsx';
import { Workspace } from './panels/Workspace.tsx';
import { readReferenceImage, type ReferenceImage } from './referenceImage.ts';
import { projectThumbnail } from './projectThumbnail.ts';
import { listRecentProjects, readRecentProject, rememberRecentProject, type RecentProject } from './recentProjects.ts';
import { AUTOSAVE_DELAY, MAX_RECOVERY_DELAY, clearRecovery, readRecovery, writeRecovery, type Recovery } from './projectRecovery.ts';
import { ThemeContext } from './ThemeContext.ts';
import { useVoxelSelection } from './useVoxelSelection.ts';
import { usePrintFeatures } from './usePrintFeatures.ts';
import { useDesktopMcp } from './useDesktopMcp.ts';
import type { CameraMode, FeatureError, Target } from './Viewport.tsx';
import type { EditReply, EditRequest } from './workers/edit.worker.ts';
import type { PrintReply, PrintRequest } from './workers/print.worker.ts';

const emptyMeshes = new Map<string, DisplayMesh>();
const defaultCameraMode: CameraMode = '3d';
const projectSaved = message('app.projectSaved');
type ProjectAction = 'new' | 'open' | 'quit';
type AppStage = 'starting' | 'welcome' | 'picker' | 'editor';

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
  const translations = useLanguage();
  const { t } = translations;
  const [initial] = useState(blankProject);
  const [initialModel] = useState(() => new VoxelModel(initial.cells, undefined, initial.features, paletteEntries(initial.palette, initial.paletteNames)));
  const model = useRef(initialModel);
  const swatches = model.current.palette;
  const generation = useRef(0);
  const [appearance, setAppearance, appearanceKey] = useAppearance();
  const [stage, setStage] = useState<AppStage>('starting');
  const [hasProject, setHasProject] = useState(false);
  const [recent, setRecent] = useState<RecentProject[]>();
  const [projectAction, setProjectAction] = useState<ProjectAction | null>(null);
  const [dialogError, setDialogError] = useState<UiMessage>();
  const [filePending, setFilePending] = useState(false);
  const [file, setFile] = useState<ProjectFile>();
  const [saving, setSaving] = useState(false);
  const [failedKey, setFailedKey] = useState<string>();
  const [downloaded, setDownloaded] = useState(false);
  const [recovered, setRecovered] = useState(false);
  const [recoverySource, setRecoverySource] = useState<string>();
  const [startupRecovery, setStartupRecovery] = useState<Recovery>();
  const [choice, setChoice] = useState<ProjectChoice>();
  const fileBusy = useRef(false);
  const autosaveTimer = useRef<number | undefined>(undefined);
  const recoveryDue = useRef<number | undefined>(undefined);
  const recoveryExists = useRef(false);
  const recoveryCleanup = useRef<Promise<void> | undefined>(undefined);
  const [revision, setRevision] = useState(0);
  const [voxelRevision, setVoxelRevision] = useState(0);
  const [, refreshHistory] = useState(0);
  const [bounds, setBounds] = useState(() => model.current.bounds());
  const [profile, setProfile] = useState(initial.profile);
  const [name, setName] = useState(initial.name);
  const [slots, setSlots] = useState<[Color, Color]>([initial.palette[0], initial.palette[1]]);
  const [tool, setTool] = useState<Tool>('deposit');
  const [mode, setMode] = useState<CameraMode>(defaultCameraMode);
  const [activeLayer, setActiveLayer] = useState<number | null>(null);
  const [grid, setGrid] = useState(true);
  const [orbitTool, setOrbitTool] = useState(false);
  const [reference, setReference] = useState<ReferenceImage>();
  const [editingReference, setEditingReference] = useState(false);
  const [fit, setFit] = useState(0);
  const [printFit, setPrintFit] = useState(0);
  const [full, setFull] = useState(emptyMeshes);
  const [sliced, setSliced] = useState(emptyMeshes);
  const [print, setPrint] = useState<{ key: string; mesh?: PrintMesh; error?: UiMessage; featureId?: string }>();
  const [backing, setBacking] = useState<{ key: string; outline: BackingOutline }>();
  const [status, setStatus] = useState<UiMessage>();
  const [exporting, setExporting] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const referenceRequest = useRef(0);
  const editWorker = useRef<Worker | null>(null);
  const printWorker = useRef<Worker | null>(null);
  const editFrame = useRef(0);
  const editQueue = useRef(new Set<string>());
  const stroke = useRef(new Set<string>());
  const drawingStroke = useRef(false);
  const lastStroke = useRef<Target | undefined>(undefined);
  const ticket = useRef(0);
  const pendingExport = useRef<{ id: number; filename: string; mime: string } | null>(null);
  const mcpPrintJobs = useRef(new Map<number, (reply: PrintResult | Error) => void>());
  const { name: _profileName, colorMode: _colorMode, magnetDefaults, keychainDefaults, ...geometryProfile } = profile;
  const buildKey = `${generation.current}:${revision}:${JSON.stringify(geometryProfile)}`;
  const backingKey = JSON.stringify([generation.current, voxelRevision, profile.pitch, profile.baseOffset,
    profile.baseOuter, profile.baseInner, profile.reliefOuter, profile.reliefInner]);
  // Saved state: the document is clean while it matches what was last saved or loaded.
  const documentKey = JSON.stringify([generation.current, model.current.historyState, name, profile, swatches]);
  const latestKey = useRef(documentKey);
  useLayoutEffect(() => { latestKey.current = documentKey; }, [documentKey]);
  const [savedKey, setSavedKey] = useState(documentKey);
  const dirty = hasProject && savedKey !== documentKey;
  useEffect(() => {
    if (status !== projectSaved) return;
    if (dirty) { setStatus(undefined); return; }
    const timer = window.setTimeout(() => setStatus(current => current === projectSaved ? undefined : current), 2500);
    return () => window.clearTimeout(timer);
  }, [status, dirty, savedKey]);
  let saveState: SaveState = 'unsaved';
  if (downloaded) saveState = 'downloaded';
  if (file) saveState = 'saved';
  if (dirty) saveState = 'edited';
  if (recovered) saveState = 'recovered';
  if (failedKey === documentKey) saveState = 'failed';
  if (saving) saveState = 'saving';
  const markClean = useRef(false);
  useLayoutEffect(() => {
    if (!markClean.current) return;
    markClean.current = false;
    setSavedKey(documentKey);
  });
  const settings = useRef({ profile, activeLayer, buildKey, backingKey });
  settings.current = { profile, activeLayer, buildKey, backingKey };

  useEffect(() => {
    void listRecentProjects().then(setRecent, () => setRecent([]));
  }, []);

  useEffect(() => {
    let active = true;
    void readRecovery().then(snapshot => {
      if (!active) return;
      if (snapshot) {
        recoveryExists.current = true;
        setStartupRecovery(snapshot);
      } else {
        setStage(hasCompletedWelcome() ? 'picker' : 'welcome');
      }
    }).catch(error => {
      if (!active) return;
      setDialogError(describeError(message('app.recoveryReadFailed'), error));
      setStage(hasCompletedWelcome() ? 'picker' : 'welcome');
    });
    return () => { active = false; };
  }, []);

  function discardRecovery() {
    window.clearTimeout(autosaveTimer.current);
    recoveryDue.current = undefined;
    if (recoveryExists.current) {
      recoveryExists.current = false;
      recoveryCleanup.current = clearRecovery().catch(error => {
        recoveryExists.current = true;
        throw error;
      });
    }
    return recoveryCleanup.current;
  }

  useLayoutEffect(() => {
    if (!dirty) {
      void discardRecovery()?.catch(error => setStatus(describeError(message('app.recoveryClearFailed'), error)));
      return;
    }
    const now = performance.now();
    recoveryDue.current ??= now + MAX_RECOVERY_DELAY;
    const timer = window.setTimeout(() => {
      recoveryDue.current = undefined;
      recoveryExists.current = true;
      void writeRecovery(projectSnapshot(), file?.path ?? recoverySource)
        .catch(error => setStatus(describeError(message('app.autosaveFailed'), error)));
    }, Math.min(AUTOSAVE_DELAY, recoveryDue.current - now));
    autosaveTimer.current = timer;
    return () => {
      window.clearTimeout(timer);
    };
  }, [dirty, documentKey, file, recoverySource]);

  useLayoutEffect(() => {
    if (!dirty || isTauri()) return;
    function beforeUnload(event: BeforeUnloadEvent) {
      event.preventDefault();
      event.returnValue = true;
    }
    window.addEventListener('beforeunload', beforeUnload);
    return () => window.removeEventListener('beforeunload', beforeUnload);
  }, [dirty]);

  const requestClose = useEffectEvent(() => requestProjectAction('quit'));
  useEffect(() => {
    if (!isTauri()) return;
    let active = true;
    const listener = getCurrentWindow().onCloseRequested(event => {
      event.preventDefault();
      if (active) requestClose();
    });
    void listener.catch(error => {
      if (active) setStatus(describeError(message('app.closeFailed'), error));
    });
    return () => {
      active = false;
      void listener.then(unlisten => unlisten(), () => undefined);
    };
  }, []);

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

  function patchSelectionMeshes(chunks: Set<string>, placed?: readonly VoxelSpan[]) {
    patchMeshes(chunks);
    if (placed && activeLayer !== null) {
      const visible = placed.reduce((top, span) => Math.max(top, span.z + height(span.runs)), activeLayer);
      if (visible !== activeLayer) setActiveLayer(visible);
    }
  }

  const selection = useVoxelSelection({
    model: model.current, tool,
    onMove: () => { setTool('move'); setOrbitTool(false); setEditingReference(false); },
    onEdit: patchSelectionMeshes,
    onPaste: (spans: readonly VoxelSpan[]) => {
      if (profile.colorMode !== 'indexed') return;
      const colors = new Set<Color>();
      for (const { runs } of spans) for (const run of runs) colors.add(run.color);
      model.current.includePaletteColors(colors);
    },
    onError: () => setStatus(message('selection.doesNotFit')),
  });
  const attachments = usePrintFeatures({
    model: model.current, tool, profile, bounds, onEdit: () => setRevision(value => value + 1),
    onPlaced: () => setTool('cursor'),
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
    edit.onerror = () => setStatus(message('app.editWorkerStopped'));
    printer.onerror = () => {
      for (const complete of mcpPrintJobs.current.values()) complete(new Error('The print worker stopped.'));
      if (pendingExport.current) setStatus(message('app.exportWorkerStopped'));
      pendingExport.current = null;
      setExporting(false);
      setPrint({ key: settings.current.buildKey, error: message('app.printWorkerStopped') });
    };
    printer.onmessage = async ({ data }: MessageEvent<PrintReply>) => {
      if (data.kind === 'preview') {
        if (settings.current.buildKey === data.key) {
          const error = data.diagnostic ?? (data.error ? describeError(message('app.printFailed'), data.error) : undefined);
          setPrint({ ...data, error });
          if (data.mesh?.backing) setBacking({ key: settings.current.backingKey, outline: data.mesh.backing });
        }
        return;
      }
      const mcpJob = mcpPrintJobs.current.get(data.ticket);
      if (mcpJob) {
        mcpJob(data);
        return;
      }
      if (data.kind !== 'export') return;
      const request = pendingExport.current;
      if (request?.id !== data.ticket) return;
      pendingExport.current = null;
      try {
        if (data.error || !data.bytes) {
          setStatus(data.diagnostic ?? describeError(message('app.exportFailed'), data.error));
          return;
        }
        if (await saveBytes(data.bytes, request.filename, request.mime)) setStatus(message('app.exported', { filename: request.filename }));
      } catch (error) {
        setStatus(describeError(message('app.exportFailed'), error));
      } finally { setExporting(false); }
    };
    sendMeshes(model.current.chunkKeys, true);
    return () => {
      cancelAnimationFrame(editFrame.current);
      editFrame.current = 0;
      edit.terminate();
      printer.terminate();
      for (const complete of mcpPrintJobs.current.values()) complete(new Error('The print worker stopped.'));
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

  function replaceProject(project: Project, opened?: ProjectFile, recovery?: Recovery) {
    selection.clear();
    attachments.reset();
    if (isFeatureTool(tool)) setTool('cursor');
    removeReference();
    generation.current++;
    cancelAnimationFrame(editFrame.current);
    editFrame.current = 0;
    editQueue.current.clear();
    drawingStroke.current = false;
    model.current = new VoxelModel(project.cells, undefined, project.features, paletteEntries(project.palette, project.paletteNames));
    setName(project.name);
    setFile(opened);
    setRecovered(Boolean(recovery));
    setRecoverySource(recovery?.source);
    setFailedKey(undefined);
    setDownloaded(false);
    setProfile(project.profile);
    setSlots([project.palette[0] ?? DEFAULT_PALETTE[0], project.palette[1] ?? DEFAULT_PALETTE[1]]);
    chooseCamera(defaultCameraMode);
    setActiveLayer(null);
    setBounds(model.current.bounds());
    setFull(emptyMeshes);
    setSliced(emptyMeshes);
    setPrint(undefined);
    setBacking(undefined);
    setRevision(value => value + 1);
    setFit(value => value + 1);
    setPrintFit(value => value + 1);
    setStatus(undefined);
    setDialogError(undefined);
    setHasProject(true);
    setStage('editor');
    settings.current = { ...settings.current, profile: project.profile, activeLayer: null };
    markClean.current = !recovery;
    sendMeshes(model.current.chunkKeys, true);
  }

  function setSlot(index: number, color: Color) {
    setSlots(previous => index === 0 ? [color, previous[1]] : [previous[0], color]);
  }
  function chooseCamera(next: CameraMode) {
    setMode(next);
    setOrbitTool(false);
  }

  function chooseTool(next: Tool) {
    if (isFeatureTool(next) && !attachments.available) {
      setStatus(message(attachments.unavailableHint));
      return;
    }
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
      drawingStroke.current = false;
      if (current.finish()) refreshHistory(value => value + 1);
      lastStroke.current = undefined;
      return;
    }
    if (isSelectionTool(tool) || isFeatureTool(tool) || tool === 'move' || tool === 'cursor') return;
    if (phase === 'start') {
      drawingStroke.current = true;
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
  function projectSnapshot(): Project {
    return projectFromModel(model.current, name, profile);
  }
  async function projectFileOperation<T>(operation: () => Promise<T>, fallback: UiMessage, inDialog: boolean) {
    if (fileBusy.current) return;
    fileBusy.current = true;
    setFilePending(true);
    if (inDialog) setDialogError(undefined);
    try {
      return await operation();
    } catch (error) {
      const issue = describeError(error instanceof SyntaxError ? message('app.invalidJson') : fallback, error);
      if (inDialog) setDialogError(issue);
      else setStatus(issue);
    } finally {
      fileBusy.current = false;
      setFilePending(false);
    }
  }
  async function recordProject(path: string, project: Project, text: string, opened?: ProjectFile) {
    try {
      const filename = path.split(/[\\/]/).at(-1) || path;
      const handle = opened?.kind === 'browser' ? opened.handle : undefined;
      const entry = { id: path, name: project.name || t('project.untitled'), filename, handle, thumbnail: projectThumbnail(project.cells) };
      setRecent(await rememberRecentProject(entry, text));
    } catch { /* A project can still be opened or saved when recent history is unavailable. */ }
  }
  function askChoice(kind: ProjectChoice['kind'], name: string) {
    return new Promise<boolean>(resolve => setChoice({ kind, name, answer: result => {
      setChoice(undefined);
      resolve(result);
    } }));
  }
  async function saveProject(saveAs = false, inDialog = false) {
    if (!saveAs && file && !dirty) return true;
    return projectFileOperation(async () => {
      setSaving(true);
      try {
        return await writeDocument(saveAs, inDialog);
      } catch (error) {
        setFailedKey(documentKey);
        const reason = error instanceof Error ? error.message : error;
        if (reason === 'project-changed') {
          if (inDialog) setDialogError(message('app.projectChanged'));
          else setStatus(message('app.projectChanged'));
          return false;
        }
        throw error;
      } finally {
        setSaving(false);
      }
    }, message('app.saveFailed'), inDialog);
  }
  async function writeDocument(saveAs: boolean, inDialog: boolean) {
    const project = projectSnapshot();
    const bytes = writeProject(project);
    const result = await saveProjectFile(bytes, `${safeName(name)}.edigraph`, file, saveAs, t('project.fileType'));
    if (!result) return false;
    if ('download' in result && !await askChoice('download', result.download)) return false;
    const target = 'file' in result ? result.file : undefined;
    const path = 'file' in result ? result.file.path : result.download;
    setFile(target);
    setRecovered(false);
    setRecoverySource(undefined);
    setFailedKey(undefined);
    setDownloaded('download' in result);
    setSavedKey(documentKey);
    setStatus(projectSaved);
    await recordProject(path, project, new TextDecoder().decode(bytes), target);
    // Editing remains possible while an asynchronous write is completing.
    if (latestKey.current !== documentKey) return false;
    try {
      await discardRecovery();
    } catch (error) {
      const issue = describeError(message('app.savedRecoveryClearFailed'), error);
      if (inDialog) setDialogError(issue);
      else setStatus(issue);
      return false;
    }
    return latestKey.current === documentKey;
  }
  function continueWelcome() {
    translations.selectLanguage(translations.language);
    completeWelcome();
    setStage('picker');
  }
  function performProjectAction(action: ProjectAction) {
    if (action === 'quit') {
      void projectFileOperation(async () => {
        await discardRecovery();
        await getCurrentWindow().destroy();
      }, message('app.closeFailed'), projectAction === 'quit');
      return;
    }
    setProjectAction(null);
    setDialogError(undefined);
    if (action === 'new') setStage('picker');
    else void browseProject();
  }
  function requestProjectAction(action: ProjectAction) {
    if (fileBusy.current || projectAction === action) return;
    if (stage === 'starting') {
      if (action === 'quit') void getCurrentWindow().destroy();
      return;
    }
    if (!dirty) performProjectAction(action);
    else {
      setDialogError(undefined);
      setProjectAction(action);
    }
  }
  async function saveBeforeProjectAction() {
    if (projectAction && await saveProject(false, true)) performProjectAction(projectAction);
  }
  function runMcpPrint(job: (ticket: number) => PrintJob, signal: AbortSignal): Promise<PrintResult> {
    return new Promise((resolve, reject) => {
      const printer = printWorker.current;
      if (!printer) throw new Error('The print worker is unavailable.');
      signal.throwIfAborted();
      const id = ++ticket.current;
      const abort = () => complete(new Error('The MCP print request timed out.'));
      function complete(reply: PrintResult | Error) {
        mcpPrintJobs.current.delete(id);
        signal.removeEventListener('abort', abort);
        if (reply instanceof Error) reject(reply);
        else if (reply.error) reject(new Error(reply.error));
        else resolve(reply);
      }
      mcpPrintJobs.current.set(id, complete);
      signal.addEventListener('abort', abort, { once: true });
      try {
        printer.postMessage(job(id));
      } catch (error) {
        complete(error instanceof Error ? error : new Error(String(error)));
      }
    });
  }

  function requireMcpProject() {
    if (!hasProject) throw new Error('Load or create a project first.');
    return model.current;
  }

  const mcp = useDesktopMcp({
    snapshot: () => {
      requireMcpProject();
      return { project: projectSnapshot(), key: buildKey, documentKey, dirty };
    },
    inspect: requireMcpProject,
    async markSaved(key) {
      // The MCP tool writes a new copy. It never updates an existing editor file.
      if (file || key !== documentKey || fileBusy.current) return;
      const saved = await projectFileOperation(async () => {
        await discardRecovery();
        setRecovered(false);
        setFailedKey(undefined);
        setSavedKey(key);
        setStatus(projectSaved);
        return true;
      }, message('app.savedRecoveryClearFailed'), false);
      if (!saved) throw new Error(t('app.savedRecoveryClearFailed'));
    },
    async load(project, replaceUnsaved) {
      if (stage === 'starting' || stage === 'welcome' || projectAction || fileBusy.current) throw new Error('Finish the open dialog before loading a project.');
      if (drawingStroke.current || selection.pasting) throw new Error('Finish the current edit before opening another project.');
      if (!replaceUnsaved && dirty) {
        throw new Error('Save the current document or set replaceUnsaved to true.');
      }
      const loaded = await projectFileOperation(async () => {
        await discardRecovery();
        flushSync(() => replaceProject(project));
        return true;
      }, message('app.openFailed'), stage === 'picker');
      if (!loaded) throw new Error(t('app.openFailed'));
    },
    edit(operation) {
      const current = requireMcpProject();
      if (stage !== 'editor' || projectAction || fileBusy.current) throw new Error('Finish choosing or saving a project before editing.');
      if (drawingStroke.current || selection.pasting) throw new Error('Finish the current editor gesture before editing.');
      return flushSync(() => {
        const before = current.revision;
        let changedVoxels = false;
        const result = operation({
          model: current, profile, primaryColor: slots[0], setName, paletteChanged: syncPaletteChange,
          setProfile(next) {
            if (profile.colorMode !== 'indexed' && next.colorMode === 'indexed') current.includePaletteColors(slots);
            setProfile(next);
          },
          voxelsChanged(chunks, placed) {
            if (!chunks.size) return;
            changedVoxels = true;
            selection.clear();
            patchSelectionMeshes(chunks, placed);
          },
        });
        if (current.revision !== before) {
          attachments.reset();
          if (!changedVoxels) setRevision(value => value + 1);
        }
        return result;
      });
    },
    print: runMcpPrint,
  });
  async function chooseProject(project: Project) {
    await projectFileOperation(async () => {
      await discardRecovery();
      replaceProject(project);
    }, message('app.openFailed'), true);
  }
  async function loadProjectFile(path: string, text: string, opened?: ProjectFile) {
    const project = readProject(text);
    await discardRecovery();
    replaceProject(project, opened);
    await recordProject(path, project, text, opened);
  }
  async function browseProject() {
    if (fileBusy.current) return;
    if (!canPickProject()) { fileInput.current?.click(); return; }
    await projectFileOperation(async () => {
      const opened = await openProject(t('project.fileType'));
      if (opened) await loadProjectFile(opened.file.path, opened.text, opened.file);
    }, message('app.openFailed'), stage === 'picker');
  }
  async function readFile(event: ChangeEvent<HTMLInputElement>) {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file || stage === 'welcome') return;
    await projectFileOperation(async () => {
      await loadProjectFile(file.name, await file.text());
    }, message('app.openFailed'), stage === 'picker');
  }
  async function openRecentProject(entry: RecentProject) {
    await projectFileOperation(async () => {
      if (isTauri() || entry.handle) {
        try {
          const opened = entry.handle ? await readBrowserProject(entry.handle) : await readDesktopProject(entry.id);
          await loadProjectFile(opened.file.path, opened.text, opened.file);
          return;
        } catch (error) {
          if (error === 'choose-project') {
            // Older versions only stored the path in IndexedDB. Ask for access once.
            const opened = await openProject(t('project.fileType'), entry.id);
            if (opened) await loadProjectFile(opened.file.path, opened.text, opened.file);
            return;
          }
        }
      }
      if (!await askChoice('cached', entry.filename)) return;
      const text = await readRecentProject(entry.id);
      const project = readProject(text);
      await discardRecovery();
      replaceProject(project, undefined, { project, source: entry.id });
    }, message('app.recentFailed'), true);
  }
  function resolveRecovery(restore: boolean) {
    if (!startupRecovery) return;
    if (restore) {
      replaceProject(startupRecovery.project, undefined, startupRecovery);
      setStartupRecovery(undefined);
      setStatus(message('app.projectRecovered'));
      return;
    }
    void projectFileOperation(async () => {
      await discardRecovery();
      setStartupRecovery(undefined);
      setStage(hasCompletedWelcome() ? 'picker' : 'welcome');
    }, message('app.recoveryClearFailed'), true);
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
      if (request === referenceRequest.current) setStatus(message('app.referenceFailed', { filename: file.name }));
    }
  }
  function removeReference() {
    referenceRequest.current++;
    setReference(undefined);
    setEditingReference(false);
  }
  function exportFile(options: ExportOptions | DesktopImageFormat) {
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
  async function exportPreview(blob: Blob) {
    const extension = blob.type === 'image/jpeg' ? 'jpg' : 'png';
    const filename = `${safeName(name)}-3d-preview.${extension}`;
    const saved = await saveBytes(new Uint8Array(await blob.arrayBuffer()), filename, blob.type);
    if (saved) setStatus(message('app.exported', { filename }));
    return Boolean(saved);
  }

  useEffect(() => {
    function onKey(event: KeyboardEvent) {
      if (event.defaultPrevented || stage !== 'editor' || projectAction) return;
      const key = event.key.toLowerCase();
      if ((event.ctrlKey || event.metaKey) && key === 's' && !event.altKey) {
        event.preventDefault();
        if (!event.repeat && !fileBusy.current && !drawingStroke.current && !document.querySelector('dialog[open]')) {
          void saveProject(event.shiftKey);
        }
        return;
      }
      if (fileBusy.current) return;
      if (event.target instanceof HTMLElement && (event.target.matches('input,select,textarea') || event.target.isContentEditable)) return;
      if (event.ctrlKey || event.metaKey) {
        if (key === 'z' || key === 'y') {
          event.preventDefault();
          if (event.shiftKey || key === 'y') redo();
          else undo();
        }
        if (key === 'o') { event.preventDefault(); requestProjectAction('open'); }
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
          if (isFeatureTool(tool)) chooseTool('cursor');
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
        if (next && !(event.repeat && isFeatureTool(next))) chooseTool(next);
        if (key === 'x') swapColors();
        if (key === 'g') setGrid(value => !value);
      }
    }
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  let exact: PrintMesh | undefined;
  let printError: string | undefined;
  let featureError: FeatureError | undefined;
  if (print?.key === buildKey) {
    exact = print.mesh;
    printError = renderMessage(print.error, translations);
    if (print.featureId && printError) featureError = { id: print.featureId, message: printError };
  }
  const scene = { model: model.current, bounds, profile, tool, appearance: appearanceKey };
  const viewControls = <ViewControls activeLayer={activeLayer} modelHeight={bounds?.height ?? 1} onActiveLayer={setActiveLayer}
    mode={mode} onMode={chooseCamera} />;
  let dockOptions = null;
  let workspaceOptions = null;
  let properties;
  if (attachments.selected) {
    properties = <FeatureProperties key={attachments.selected.id} feature={attachments.selected} index={attachments.index}
      canCenter={Boolean(bounds)} onChange={attachments.change} onDelete={attachments.remove}
      onCenter={attachments.center} onPreview={attachments.preview} />;
  }
  let backingOutline: BackingOutline | undefined;
  const showBacking = isFeatureTool(tool) || (tool === 'cursor' && attachments.editing.features.length > 0);
  if (showBacking && bounds && profile.baseEnabled && backing?.key === backingKey) {
    backingOutline = backing.outline;
  }
  if (isSelectionTool(tool) && !orbitTool) {
    const options = <SelectionOptions depth={selection.depth} onChange={selection.setDepth} />;
    if (appearance.theme === 'arcade') dockOptions = <Panel className="selection-panel" title={t('selection.title')}>{options}</Panel>;
    else workspaceOptions = options;
  }
  const selectionActions = <SelectionActions selection={selection} moving={tool === 'move' && !orbitTool} onMove={() => chooseTool('move')} />;
  const referenceControls = <ReferenceImageControls reference={reference} editing={editingReference}
    onToggleEdit={() => { setEditingReference(value => !value); setOrbitTool(false); }}
    onLoad={file => void loadReference(file)}
    onAdjust={settings => setReference(value => value && { ...value, ...settings })} onRemove={removeReference} />;

  let editor = <main className="app" inert={filePending && !projectAction}
    onDragOver={event => {
      if (event.defaultPrevented || !event.dataTransfer.types.includes('Files')) return;
      event.preventDefault();
      event.dataTransfer.dropEffect = 'none';
    }}
    onDrop={event => { if (event.dataTransfer.types.includes('Files')) event.preventDefault(); }}>
    <TopBar name={name} onRename={setName} saveState={saveState} path={file?.path} busy={filePending}
      onNew={() => requestProjectAction('new')} onOpen={() => requestProjectAction('open')} onSave={as => void saveProject(as)}
      canUndo={model.current.canUndo || selection.pasting} canRedo={model.current.canRedo} onUndo={undo} onRedo={redo}
      exportMenu={{
        features: listExportFeatures(Boolean(bounds), profile, model.current.features()), exporting, onExport: exportFile,
        previewMesh: exact, previewError: printError, onExportPreview: exportPreview,
        inspectImage: () => ({ info: inspectImageMap(model.current.cells()), indexed: profile.colorMode === 'indexed' }),
      }}
      appearance={appearance} onAppearance={setAppearance} viewControls={viewControls} mcp={mcp} />
    <ToolDock tool={tool} orbitTool={orbitTool} onTool={chooseTool} options={dockOptions} palette={{
      colorMode: profile.colorMode, palette: swatches, slots, onSlot: setSlot, onSwap: swapColors,
      onAddColor: addColor, onEditColor: editColor, onDeleteColor: editColor,
    }} />
    <Workspace scene={scene} name={name} full={full} sliced={sliced} mode={mode} activeLayer={activeLayer}
      grid={grid} onGrid={() => setGrid(value => !value)} orbitTool={orbitTool}
      onOrbitTool={() => { setOrbitTool(value => !value); setEditingReference(false); }}
      fit={fit} onFit={() => setFit(value => value + 1)} onStroke={applyStroke} onSelectionStroke={selection.onStroke}
      selection={selection.overlay} selectionOptions={workspaceOptions} selectionActions={selectionActions}
      featureEditing={attachments.editing} featureError={featureError} backing={backingOutline}
      reference={reference} editingReference={editingReference} referenceControls={referenceControls}
      onLoadReference={file => void loadReference(file)}
      onReferenceTransform={rect => setReference(value => {
        if (value && value.image === reference?.image) return { ...value, ...rect };
        return value;
      })}
      tool={tool} slots={slots} viewControls={viewControls} />
    <PrintPanel scene={scene} chunks={full} exact={exact} error={printError} hasFeatureError={Boolean(featureError)} fit={printFit}
      onResetCamera={() => setPrintFit(value => value + 1)} onProfile={adjustProfile} properties={properties} />
    <Notice message={renderMessage(status, translations)} onDismiss={() => setStatus(undefined)} />
  </main>;
  if (!hasProject) editor = <main className="startup-background" />;

  let dialog = null;
  if (choice) {
    dialog = <ProjectChoiceDialog {...choice} />;
  } else if (startupRecovery) {
    dialog = <ProjectChoiceDialog kind="recovery" name={startupRecovery.source || startupRecovery.project.name || t('project.untitled')}
      busy={filePending} error={renderMessage(dialogError, translations)} answer={resolveRecovery} />;
  } else if (projectAction) {
    dialog = <UnsavedProjectDialog name={name} quitting={projectAction === 'quit'} busy={filePending} error={renderMessage(dialogError, translations)}
      onCancel={() => setProjectAction(null)} onDiscard={() => performProjectAction(projectAction)}
      onSave={() => void saveBeforeProjectAction()} />;
  } else if (stage === 'welcome') {
    dialog = <WelcomeDialog appearance={appearance} onAppearance={setAppearance} onContinue={continueWelcome} />;
  } else if (stage === 'picker' && recent) {
    let closePicker: (() => void) | undefined;
    if (hasProject) closePicker = () => setStage('editor');
    dialog = <ModelPicker recent={recent} busy={filePending} error={renderMessage(dialogError, translations)} onChoose={project => void chooseProject(project)}
      onRecent={entry => void openRecentProject(entry)} onBrowse={() => void browseProject()} onDismiss={closePicker} />;
  }

  return <ThemeContext.Provider value={appearance.theme}>
    {editor}
    <input ref={fileInput} type="file" accept=".edigraph,.json" hidden onChange={readFile} />
    {dialog}
  </ThemeContext.Provider>;
}
