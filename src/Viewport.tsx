import { useLanguage } from './i18n/LanguageProvider.tsx';
import { useEffect, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import {
  Box3, DoubleSide, EdgesGeometry, Group, LineBasicMaterial, LineSegments,
  Mesh, MeshBasicMaterial, OrthographicCamera, Plane, PlaneGeometry, Raycaster, Scene,
  ShaderMaterial, SRGBColorSpace, Vector2, Vector3, WebGLRenderer, BoxGeometry,
} from 'three';
import { CHUNK_SIZE, height, type Bounds, type Point, type Profile, type Tool, type VoxelModel } from './core/model.ts';
import { isSelectionTool, type SelectionOverlay } from './core/selection.ts';
import type { DisplayMesh } from './core/edit-mesh.ts';
import type { BackingOutline, PrintMesh } from './core/print.ts';
import type { ReferenceImage, ReferenceImageRect } from './referenceImage.ts';
import { ReferenceImageDisplay } from './ReferenceImageDisplay.ts';
import { SelectionDisplay } from './SelectionDisplay.ts';
import { FeatureDisplay } from './FeatureDisplay.ts';
import { lightModel, modelGeometry, modelMaterial } from './modelScene.ts';
import { featureOutlines, isFeatureTool, type Position, type PrintFeature } from './core/features.ts';

export type CameraMode = 'flat' | 'isometric' | '3d';
export type Target = Point & { occupied: boolean };
export type StrokeHandler = (phase: 'start' | 'move' | 'finish', target?: Target, alternate?: boolean) => void;
export type SelectionStrokeHandler = (phase: 'start' | 'move' | 'finish' | 'cancel', point?: Point) => void;
export type FeatureError = { id: string; message: string };
type ClientPoint = Pick<PointerEvent, 'clientX' | 'clientY'>;
export type FeatureEditing = {
  features: readonly PrintFeature[];
  selected?: string;
  onSelect: (id?: string) => void;
  onPlace: (point: Position) => void;
  onDrag: (phase: 'move' | 'finish' | 'cancel', feature: PrintFeature, point?: Position) => void;
};
/** Props shared by the workspace and print views. */
export type SceneProps = Pick<ViewportProps, 'model' | 'bounds' | 'profile' | 'tool' | 'appearance'>;
type ViewportProps = {
  kind: 'workspace' | 'print';
  chunks: Map<string, DisplayMesh>;
  exact?: PrintMesh;
  mode: CameraMode;
  bounds?: Bounds;
  profile: Profile;
  model: VoxelModel;
  activeLayer: number | null;
  grid: boolean;
  orbitTool?: boolean;
  fit: number;
  tool: Tool;
  /** Changes whenever the theme or color scheme changes, so the view rereads its color tokens. */
  appearance: string;
  onStroke?: StrokeHandler;
  onSelectionStroke?: SelectionStrokeHandler;
  selection?: SelectionOverlay;
  featureEditing?: FeatureEditing;
  featureError?: FeatureError;
  backing?: BackingOutline;
  reference?: ReferenceImage;
  editingReference?: boolean;
  onReferenceTransform?: (rect: Partial<ReferenceImageRect>) => void;
  onHover?: (target?: Target) => void;
  onZoom?: (zoom: number) => void;
};

function rgb(hex: string) {
  const value = Number.parseInt(hex.replace('#', '').slice(0, 6), 16) || 0;
  return new Vector3((value >> 16 & 255) / 255, (value >> 8 & 255) / 255, (value & 255) / 255);
}

/** Reads the view colors from the theme's CSS custom properties. */
function readTokens(element: HTMLElement) {
  const style = getComputedStyle(element);
  const token = (name: string, fallback: string) => style.getPropertyValue(name).trim() || fallback;
  const blocked = token('--view-blocked', '#d54052');
  return {
    grid: rgb(token('--view-grid', '#8c6bb8')),
    gridStrength: Number(token('--view-grid-strength', '1')) || 1,
    hover: token('--view-hover', '#7137f0'),
    blocked,
    featureError: token('--view-feature-error', blocked),
  };
}

function gridMaterial() {
  return new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    side: DoubleSide,
    uniforms: { pitch: { value: 2.5 }, offset: { value: new Vector2() }, ink: { value: new Vector3() }, strength: { value: 1 } },
    vertexShader: `
      uniform vec2 offset;
      varying vec2 worldXY;
      void main() {
        worldXY = (modelMatrix * vec4(position, 0.0)).xy + offset;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }`,
    fragmentShader: `
      uniform float pitch;
      uniform vec3 ink;
      uniform float strength;
      varying vec2 worldXY;
      float lineAt(vec2 xy) {
        vec2 width = max(fwidth(xy), vec2(0.0001));
        vec2 d = abs(fract(xy - 0.5) - 0.5) / width;
        float fade = 1.0 - smoothstep(0.3, 0.9, max(width.x, width.y));
        return (1.0 - min(1.0, min(d.x, d.y))) * fade;
      }
      void main() {
        vec2 xy = worldXY / pitch;
        float amount = max(lineAt(xy) * 0.23, lineAt(xy / 5.0) * 0.27);
        gl_FragColor = vec4(ink, min(1.0, amount * strength));
      }`,
  });
}

export function Viewport(props: ViewportProps) {
  const { t } = useLanguage();
  const host = useRef<HTMLDivElement>(null);
  const featureTooltip = useRef<HTMLDivElement>(null);
  const latest = useRef(props);
  const update = useRef<() => void>(() => {});
  const [unavailable, setUnavailable] = useState(false);
  latest.current = props;

  useEffect(() => {
    const element = host.current!;
    const tooltip = featureTooltip.current;
    let renderer: WebGLRenderer;
    try { renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'high-performance' }); }
    catch { setUnavailable(true); return; }
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setClearColor(0, 0);
    renderer.outputColorSpace = SRGBColorSpace;
    renderer.domElement.className = 'view-canvas';
    element.appendChild(renderer.domElement);

    const canvas = renderer.domElement;
    const scene = new Scene();
    const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, 1e6);
    const material = modelMaterial();
    const objects = new Group();
    scene.add(objects);
    lightModel(scene);

    const grid = new Mesh(new PlaneGeometry(2, 2), gridMaterial());
    grid.visible = false;
    scene.add(grid);
    const referenceDisplay = props.kind === 'workspace' ? new ReferenceImageDisplay(element) : undefined;
    const reference = referenceDisplay?.mesh;
    if (reference) scene.add(reference);
    const unit = new BoxGeometry(1, 1, 1);
    const hover = new LineSegments(new EdgesGeometry(unit), new LineBasicMaterial({
      color: '#7137f0', transparent: true, depthTest: false, depthWrite: false,
    }));
    unit.dispose();
    hover.renderOrder = 10;
    hover.visible = false;
    scene.add(hover);
    const selection = props.kind === 'workspace' ? new SelectionDisplay() : undefined;
    if (selection) scene.add(selection.group);
    const featureDisplay = props.kind === 'workspace' ? new FeatureDisplay() : undefined;
    if (featureDisplay) scene.add(featureDisplay.group);

    const center = new Vector3();
    const raycaster = new Raycaster();
    const box = new Box3();
    const ground = new Plane(new Vector3(0, 0, 1));
    const pointer = new Vector2();
    const hit = new Vector3();
    const dragPlane = new Plane(new Vector3(0, 0, 1));
    const dragHit = new Vector3();
    const canvasMeshes = new Map<string, { mesh: Mesh; data: DisplayMesh | PrintMesh }>();
    let lastChunks: ViewportProps['chunks'] | undefined;
    let lastExact: PrintMesh | undefined;
    let lastFeatures: FeatureEditing | undefined;
    let lastInvalidId: string | undefined;
    let hoverPointer: ClientPoint | undefined;
    let lastFeatureAppearance = '';
    let lastTool: Tool | undefined;
    let editingReference = false;
    let mode: CameraMode = props.mode;
    let appearance = '';
    let colors = readTokens(element);
    let fitToken = -1;
    let yaw = -0.98;
    let elevation = 0.90;
    let span = 70;
    let fittedSpan = span;
    let width = 1;
    let viewHeight = 1;
    let frame = 0;
    let disposed = false;
    type PointerDrag = { id: number; x: number; y: number; alt: boolean };
    type SelectionDrag = { kind: 'selection'; start: Point; world: Vector3; pitch: number };
    type ReferenceCorner = NonNullable<ReturnType<ReferenceImageDisplay['cornerAt']>>;
    type ReferenceDrag =
      | { kind: 'reference-move'; guide: ReferenceImage; offsetX: number; offsetY: number }
      | { kind: 'reference-resize'; guide: ReferenceImage; corner: ReferenceCorner };
    type FeatureDrag = { kind: 'feature'; feature: PrintFeature; start: Position; moved: boolean };
    let drag: (PointerDrag & ({ kind: 'draw' | 'pan' | 'orbit' } | SelectionDrag | ReferenceDrag | FeatureDrag)) | undefined;

    const invalidate = () => {
      if (!frame && !disposed) frame = requestAnimationFrame(() => {
        frame = 0;
        referenceDisplay?.projectHandles(camera, width, viewHeight);
        renderer.render(scene, camera);
      });
    };

    function syncCamera() {
      const aspect = width / viewHeight;
      camera.left = -span * aspect / 2;
      camera.right = span * aspect / 2;
      camera.top = span / 2;
      camera.bottom = -span / 2;
      const distance = Math.max(100, span * 3);
      if (mode === 'flat') {
        camera.up.set(0, 1, 0);
        camera.position.copy(center).add(new Vector3(0, 0, distance));
      } else {
        camera.up.set(0, 0, 1);
        camera.position.set(
          center.x + Math.cos(yaw) * Math.cos(elevation) * distance,
          center.y + Math.sin(yaw) * Math.cos(elevation) * distance,
          center.z + Math.sin(elevation) * distance,
        );
      }
      camera.lookAt(center);
      camera.far = distance * 10 + 1000;
      camera.updateProjectionMatrix();
      camera.updateMatrixWorld();
      grid.position.x = center.x;
      grid.position.y = center.y;
      const period = grid.material.uniforms.pitch.value * 5;
      grid.material.uniforms.offset.value.set(center.x % period, center.y % period);
      grid.scale.setScalar(span * 20 * Math.max(1, aspect));
      invalidate();
    }

    function fitView() {
      const { bounds, exact, profile } = latest.current;
      let sizeX = 47;
      let sizeY = 58;
      let sizeZ = 1;
      if (exact) {
        sizeX = exact.max[0] - exact.min[0];
        sizeY = exact.max[1] - exact.min[1];
        sizeZ = exact.max[2] - exact.min[2];
        center.set((exact.max[0] + exact.min[0]) / 2 + exact.origin[0],
          (exact.max[1] + exact.min[1]) / 2 + exact.origin[1], (exact.max[2] + exact.min[2]) / 2);
      } else if (bounds) {
        const margin = latest.current.kind === 'print' && profile.baseEnabled ? profile.baseOffset * 2 : 0;
        sizeX = (bounds.maxX - bounds.minX + 1) * profile.pitch + margin;
        sizeY = (bounds.maxY - bounds.minY + 1) * profile.pitch + margin;
        sizeZ = bounds.height * profile.layer;
        center.set((bounds.minX + bounds.maxX + 1) * profile.pitch / 2,
          (bounds.minY + bounds.maxY + 1) * profile.pitch / 2, sizeZ / 2);
      } else center.set(0, 0, 0);
      const features = latest.current.featureEditing?.features;
      const backing = latest.current.backing;
      if (backing || features?.length) {
        box.setFromCenterAndSize(center, new Vector3(sizeX, sizeY, sizeZ));
        if (backing) {
          for (const contour of backing.contours) {
            for (const [x, y] of contour) box.expandByPoint(new Vector3(x + backing.origin[0], y + backing.origin[1], 0));
          }
        }
        for (const feature of features ?? []) {
          for (const [x, y] of featureOutlines(feature).outer) box.expandByPoint(new Vector3(x, y, 0));
        }
        box.getCenter(center);
        sizeX = box.max.x - box.min.x;
        sizeY = box.max.y - box.min.y;
        sizeZ = box.max.z - box.min.z;
      }
      if (reference?.visible) {
        const { position, scale } = reference;
        const min = new Vector3(position.x - scale.x / 2, position.y - scale.y / 2, position.z);
        const max = new Vector3(position.x + scale.x / 2, position.y + scale.y / 2, position.z);
        if (bounds) box.setFromCenterAndSize(center, new Vector3(sizeX, sizeY, sizeZ)).expandByPoint(min).expandByPoint(max);
        else box.set(min, max);
        box.getCenter(center);
        sizeX = box.max.x - box.min.x;
        sizeY = box.max.y - box.min.y;
        sizeZ = box.max.z - box.min.z;
      }
      const aspect = width / viewHeight;
      const padding = latest.current.kind === 'print' ? 1.16 : 1.25;
      span = Math.max((sizeX + sizeY * (mode === 'flat' ? 0 : 0.18)) / aspect, sizeY + sizeZ, 12) * padding;
      fittedSpan = span;
      latest.current.onZoom?.(100);
      syncCamera();
    }

    function replace(id: string, data?: DisplayMesh | PrintMesh) {
      const old = canvasMeshes.get(id);
      if (old?.data === data) return;
      if (old) {
        objects.remove(old.mesh);
        old.mesh.geometry.dispose();
        canvasMeshes.delete(id);
      }
      if (!data?.positions.length) return;
      const mesh = new Mesh(modelGeometry(data), material);
      mesh.position.set(data.origin[0], data.origin[1], 0);
      objects.add(mesh);
      canvasMeshes.set(id, { mesh, data });
    }

    function sync() {
      const next = latest.current;
      if (next.exact !== lastExact || next.chunks !== lastChunks) {
        for (const id of canvasMeshes.keys()) {
          if (next.exact ? id !== 'print' : !next.chunks.has(id)) replace(id);
        }
        if (next.exact) replace('print', next.exact);
        else for (const [id, mesh] of next.chunks) replace(id, mesh);
        lastExact = next.exact;
        lastChunks = next.chunks;
      }
      if (next.appearance !== appearance) {
        appearance = next.appearance;
        colors = readTokens(element);
        grid.material.uniforms.ink.value.copy(colors.grid);
        grid.material.uniforms.strength.value = colors.gridStrength;
        hover.material.color.set(colors.hover);
      }
      grid.visible = next.kind === 'workspace' && next.grid;
      grid.position.z = next.activeLayer === null ? -0.015 : (next.activeLayer - 1) * next.profile.layer - 0.015;
      grid.material.uniforms.pitch.value = next.profile.pitch;
      grid.material.uniforms.offset.value.set(center.x % (next.profile.pitch * 5), center.y % (next.profile.pitch * 5));
      selection?.sync(next.selection, next.profile.pitch, next.profile.layer, next.activeLayer, colors.hover);
      const previousFeatures = lastFeatures;
      const nextFeatures = next.featureEditing;
      const invalidId = next.featureError?.id;
      if (previousFeatures?.features !== nextFeatures?.features || previousFeatures?.selected !== nextFeatures?.selected
        || invalidId !== lastInvalidId || next.appearance !== lastFeatureAppearance) {
        featureDisplay?.sync(nextFeatures?.features ?? [], nextFeatures?.selected, invalidId, colors);
        lastFeatureAppearance = next.appearance;
        lastInvalidId = invalidId;
      }
      lastFeatures = nextFeatures;
      featureDisplay?.syncBacking(next.backing, next.profile.baseColor);
      if (next.tool !== lastTool || (editingReference && !next.editingReference) || next.orbitTool) canvas.style.cursor = '';
      if (isFeatureTool(next.tool)) hover.visible = false;
      if (next.tool === 'cursor' && lastTool !== 'cursor') showTarget();
      lastTool = next.tool;
      if (next.editingReference && !editingReference) showTarget();
      editingReference = Boolean(next.editingReference);
      if (referenceDisplay) {
        const layers = Math.min(next.bounds?.height ?? 0, next.activeLayer ?? Infinity);
        const above = next.reference?.placement === 'above' && layers > 0;
        const z = above ? layers * next.profile.layer + 0.01 : -0.025;
        referenceDisplay.sync(next.reference, z, above, editingReference, colors.hover);
      }
      if (next.mode !== mode) {
        mode = next.mode;
        yaw = -0.98;
        elevation = 0.90;
        syncCamera();
      }
      if (next.fit !== fitToken) {
        fitToken = next.fit;
        if (next.kind === 'print') { yaw = -1.40; elevation = 1.07; }
        fitView();
      }
      syncFeatureTooltip();
      invalidate();
    }
    update.current = sync;

    function pointRay(event: ClientPoint) {
      const rect = canvas.getBoundingClientRect();
      pointer.set((event.clientX - rect.left) / rect.width * 2 - 1, 1 - (event.clientY - rect.top) / rect.height * 2);
      raycaster.setFromCamera(pointer, camera);
      return raycaster.ray;
    }

    function selectionPoint(event: PointerEvent, active: SelectionDrag): Point | undefined {
      if (!pointRay(event).intersectPlane(dragPlane, dragHit)) return;
      return { x: active.start.x + Math.round((dragHit.x - active.world.x) / active.pitch),
        y: active.start.y + Math.round((dragHit.y - active.world.y) / active.pitch), z: active.start.z };
    }

    const featurePlane = new Plane(new Vector3(0, 0, 1));
    function featurePoint(event: ClientPoint): Position | undefined {
      if (pointRay(event).intersectPlane(featurePlane, hit)) return { x: hit.x, y: hit.y };
    }

    function syncFeatureTooltip() {
      if (!tooltip) return;
      const { featureError, orbitTool } = latest.current;
      if (!featureError || !hoverPointer || editingReference || orbitTool) {
        tooltip.hidden = true;
        return;
      }
      const rect = element.getBoundingClientRect();
      const x = hoverPointer.clientX - rect.left;
      const y = hoverPointer.clientY - rect.top;
      const point = featurePoint(hoverPointer);
      if (x < 0 || y < 0 || x > width || y > viewHeight || !point || !featureDisplay?.pick(point, featureError.id)) {
        tooltip.hidden = true;
        return;
      }
      if (tooltip.textContent !== featureError.message) tooltip.textContent = featureError.message;
      tooltip.hidden = false;
      const left = Math.max(8, Math.min(x + 14, width - tooltip.offsetWidth - 8));
      let top = y + 16;
      if (top + tooltip.offsetHeight > viewHeight - 8) top = Math.max(8, y - tooltip.offsetHeight - 8);
      tooltip.style.transform = `translate(${left}px, ${top}px)`;
    }

    function dragFeature(event: PointerEvent, active: PointerDrag & FeatureDrag, finished = false) {
      const editing = latest.current.featureEditing;
      if (!editing) return;
      active.moved ||= Math.hypot(event.clientX - active.x, event.clientY - active.y) > 2;
      if (!active.moved) return;
      const point = featurePoint(event);
      if (!point) {
        if (finished) editing.onDrag('cancel', active.feature);
        return;
      }
      editing.onDrag(finished ? 'finish' : 'move', active.feature, {
        x: active.feature.x + point.x - active.start.x,
        y: active.feature.y + point.y - active.start.y,
      });
    }

    function transformReference(event: PointerEvent, active: PointerDrag & ReferenceDrag) {
      const current = latest.current;
      if (!current.editingReference || current.reference?.image !== active.guide.image) return;
      if (active.kind === 'reference-move') {
        if (pointRay(event).intersectPlane(dragPlane, dragHit)) {
          current.onReferenceTransform?.({ x: dragHit.x + active.offsetX, y: dragHit.y + active.offsetY });
        }
        return;
      }

      const { guide, corner } = active;
      const dx = event.clientX - active.x;
      const dy = event.clientY - active.y;
      // Project the drag along the screen diagonal so resizing works at any camera angle.
      const change = (dx * corner.dx + dy * corner.dy) / (corner.length * corner.length);
      const factor = Math.max(Math.min(1, 12 / corner.length), 1 + change);
      const width = guide.width * factor;
      const height = guide.height * factor;
      current.onReferenceTransform?.({
        x: guide.x + corner.x * (width - guide.width) / 2,
        y: guide.y + corner.y * (height - guide.height) / 2,
        width, height,
      });
    }

    function referenceCorner(event: PointerEvent) {
      const rect = canvas.getBoundingClientRect();
      return referenceDisplay?.cornerAt(event.clientX - rect.left, event.clientY - rect.top);
    }

    function pick(event: PointerEvent): Target | undefined {
      const ray = pointRay(event);
      const { profile, model, activeLayer, bounds } = latest.current;
      const { pitch, layer } = profile;
      const planeZ = activeLayer === null ? 0 : (activeLayer - 1) * layer;
      if (activeLayer === null && mode !== 'flat' && bounds) {
        let distance = Infinity;
        let best: Target | undefined;
        for (const key of model.chunkKeys) {
          const [cx, cy] = key.split(',').map(Number);
          box.min.set(cx * CHUNK_SIZE * pitch, cy * CHUNK_SIZE * pitch, 0);
          box.max.set((cx + 1) * CHUNK_SIZE * pitch, (cy + 1) * CHUNK_SIZE * pitch, bounds.height * layer);
          if (!ray.intersectBox(box, hit) || (!box.containsPoint(ray.origin) && hit.distanceToSquared(ray.origin) > distance)) continue;
          for (const cell of model.chunk(key)) {
            const count = height(cell.runs);
            box.min.set(cell.x * pitch, cell.y * pitch, 0);
            box.max.set((cell.x + 1) * pitch, (cell.y + 1) * pitch, count * layer);
            if (!ray.intersectBox(box, hit)) continue;
            const squared = hit.distanceToSquared(ray.origin);
            if (squared >= distance) continue;
            distance = squared;
            best = { x: cell.x, y: cell.y, z: Math.max(0, Math.min(count - 1, Math.floor(hit.z / layer))), occupied: true };
          }
        }
        if (best) return best;
      }
      ground.constant = -planeZ;
      if (!ray.intersectPlane(ground, hit)) return;
      const x = Math.floor(hit.x / pitch);
      const y = Math.floor(hit.y / pitch);
      const count = height(model.get(x, y));
      const z = activeLayer === null ? Math.max(0, count - 1) : activeLayer - 1;
      return { x, y, z, occupied: count > z && (activeLayer !== null || mode === 'flat') };
    }

    function showTarget(target?: Target) {
      const { profile, tool, model } = latest.current;
      hover.visible = Boolean(target) && tool !== 'move';
      if (target) {
        const z = target.z + (tool === 'deposit' && target.occupied ? 1 : 0);
        const count = height(model.get(target.x, target.y));
        const crush = tool === 'crush' && target.occupied;
        const boxHeight = crush ? count * profile.layer : profile.layer;
        const blocked = tool === 'deposit' && z < count;
        hover.material.color.set(blocked ? colors.blocked : colors.hover);
        hover.position.set((target.x + 0.5) * profile.pitch, (target.y + 0.5) * profile.pitch,
          crush ? boxHeight / 2 : z * profile.layer + boxHeight / 2);
        hover.scale.set(profile.pitch * 1.015, profile.pitch * 1.015, boxHeight * 1.02);
      }
      latest.current.onHover?.(target);
      invalidate();
    }

    function down(event: PointerEvent) {
      if (drag || event.button > 2) return;
      hoverPointer = undefined;
      syncFeatureTooltip();
      const { kind, orbitTool, tool, profile } = latest.current;
      const action = event.button === 1 || (event.shiftKey && kind === 'workspace') ? 'pan'
        : kind === 'print' || (mode === '3d' && (event.altKey || orbitTool)) ? 'orbit' : 'draw';
      event.preventDefault();
      const gesture = { id: event.pointerId, x: event.clientX, y: event.clientY, alt: event.button === 2 };
      const guide = latest.current.reference;
      if (action === 'draw' && guide && reference?.visible && editingReference) {
        if (event.button !== 0) return;
        const corner = referenceCorner(event);
        if (corner) {
          drag = { ...gesture, kind: 'reference-resize', guide, corner };
          canvas.style.cursor = corner.cursor;
        } else {
          dragPlane.constant = -reference.position.z;
          if (!pointRay(event).intersectPlane(dragPlane, dragHit)) return;
          drag = { ...gesture, kind: 'reference-move', guide, offsetX: guide.x - dragHit.x, offsetY: guide.y - dragHit.y };
        }
        canvas.setPointerCapture(event.pointerId);
        showTarget();
        return;
      }
      if (action === 'draw' && (tool === 'cursor' || isFeatureTool(tool))) {
        if (event.button !== 0) return;
        const focused = canvas.ownerDocument.activeElement;
        // Canvas pointer handling prevents the normal focus change. Commit the field before switching the inspector.
        if (focused instanceof HTMLElement && focused.matches('input, select, textarea')) {
          flushSync(() => focused.blur());
        }
        const editing = latest.current.featureEditing;
        if (!editing) return;
        const point = featurePoint(event);
        if (!point) return;
        if (isFeatureTool(tool)) { editing.onPlace(point); return; }
        const feature = featureDisplay?.pick(point);
        editing.onSelect(feature?.id);
        if (!feature) return;
        canvas.setPointerCapture(event.pointerId);
        drag = { ...gesture, kind: 'feature', feature, start: point, moved: false };
        showTarget();
        return;
      }
      if (action === 'draw' && (isSelectionTool(tool) || tool === 'move')) {
        if (event.button !== 0) return;
        const start = pick(event);
        if (!start) return;
        dragPlane.constant = -start.z * profile.layer;
        if (!raycaster.ray.intersectPlane(dragPlane, dragHit)) return;
        canvas.setPointerCapture(event.pointerId);
        drag = { ...gesture, kind: 'selection', start, world: dragHit.clone(), pitch: profile.pitch };
        latest.current.onSelectionStroke?.('start', start);
        showTarget();
        return;
      }
      canvas.setPointerCapture(event.pointerId);
      drag = { ...gesture, kind: action };
      if (action === 'draw') {
        const target = pick(event);
        latest.current.onStroke?.('start', target, drag.alt);
        showTarget(target);
      } else showTarget();
    }

    function move(event: PointerEvent) {
      if (drag && drag.id !== event.pointerId) return;
      if (tooltip) {
        hoverPointer = undefined;
        if (!drag && !event.shiftKey && !(mode === '3d' && event.altKey)) hoverPointer = event;
        syncFeatureTooltip();
      }
      if (drag?.kind === 'pan' || drag?.kind === 'orbit') {
        const dx = event.clientX - drag.x;
        const dy = event.clientY - drag.y;
        drag.x = event.clientX;
        drag.y = event.clientY;
        if (drag.kind === 'orbit' && mode !== 'flat') {
          yaw -= dx * 0.008;
          elevation = Math.min(1.54, Math.max(-1.48, elevation + dy * 0.008));
        } else {
          const right = new Vector3().setFromMatrixColumn(camera.matrixWorld, 0);
          const up = new Vector3().setFromMatrixColumn(camera.matrixWorld, 1);
          center.addScaledVector(right, -dx * span / viewHeight).addScaledVector(up, dy * span / viewHeight);
        }
        syncCamera();
      } else if (drag?.kind === 'selection') {
        latest.current.onSelectionStroke?.('move', selectionPoint(event, drag));
      } else if (drag?.kind === 'reference-move' || drag?.kind === 'reference-resize') {
        transformReference(event, drag);
      } else if (drag?.kind === 'feature') {
        dragFeature(event, drag);
      } else if (editingReference && !drag) {
        const navigating = event.shiftKey || (mode === '3d' && event.altKey);
        canvas.style.cursor = navigating ? '' : referenceCorner(event)?.cursor ?? '';
        showTarget();
      } else if (featureDisplay && latest.current.tool === 'cursor') {
        if (!latest.current.orbitTool && !event.shiftKey && !(mode === '3d' && event.altKey)) {
          const point = featurePoint(event);
          if (point && featureDisplay.pick(point)) { canvas.style.cursor = 'grab'; return; }
        }
        canvas.style.cursor = '';
      } else if (latest.current.kind === 'workspace' && !isFeatureTool(latest.current.tool)) {
        const target = pick(event);
        if (drag?.kind === 'draw') latest.current.onStroke?.('move', target, drag.alt);
        showTarget(target);
      }
    }

    function end(event: PointerEvent) {
      if (drag?.id !== event.pointerId) return;
      if (drag.kind === 'draw') latest.current.onStroke?.('finish');
      if (drag.kind === 'selection') {
        if (event.type === 'pointerup') latest.current.onSelectionStroke?.('finish', selectionPoint(event, drag));
        else latest.current.onSelectionStroke?.('cancel');
      }
      if (drag.kind === 'reference-move' || drag.kind === 'reference-resize') {
        if (event.type === 'pointerup') transformReference(event, drag);
        canvas.style.cursor = '';
      }
      if (drag.kind === 'feature') {
        if (event.type === 'pointerup') dragFeature(event, drag, true);
        else latest.current.featureEditing?.onDrag('cancel', drag.feature);
      }
      drag = undefined;
      if (canvas.hasPointerCapture(event.pointerId)) canvas.releasePointerCapture(event.pointerId);
    }

    function wheel(event: WheelEvent) {
      event.preventDefault();
      if (drag?.kind === 'reference-resize') return;
      span = Math.min(1e7, Math.max(0.7, span * Math.exp(Math.max(-120, Math.min(120, event.deltaY)) * 0.003)));
      latest.current.onZoom?.(Math.round(fittedSpan / span * 100));
      syncCamera();
      syncFeatureTooltip();
    }

    const leave = () => {
      hoverPointer = undefined;
      syncFeatureTooltip();
      if (!drag) {
        canvas.style.cursor = '';
        showTarget();
      }
    };
    const context = (event: MouseEvent) => event.preventDefault();
    canvas.addEventListener('pointerdown', down);
    canvas.addEventListener('pointermove', move);
    canvas.addEventListener('pointerup', end);
    canvas.addEventListener('pointercancel', end);
    canvas.addEventListener('lostpointercapture', end);
    canvas.addEventListener('pointerleave', leave);
    canvas.addEventListener('contextmenu', context);
    canvas.addEventListener('wheel', wheel, { passive: false });
    const resize = new ResizeObserver(() => {
      const oldWidth = width;
      width = Math.max(1, element.clientWidth);
      viewHeight = Math.max(1, element.clientHeight);
      renderer.setSize(width, viewHeight, false);
      if (oldWidth === 1) fitView();
      else syncCamera();
    });
    resize.observe(element);
    sync();
    return () => {
      disposed = true;
      cancelAnimationFrame(frame);
      resize.disconnect();
      for (const id of canvasMeshes.keys()) replace(id);
      grid.geometry.dispose();
      grid.material.dispose();
      hover.geometry.dispose();
      hover.material.dispose();
      referenceDisplay?.dispose();
      selection?.dispose();
      featureDisplay?.dispose();
      material.dispose();
      renderer.dispose();
      canvas.remove();
      update.current = () => {};
    };
  }, []);

  useEffect(() => { update.current(); });
  const label = props.kind === 'print' ? t('view.rotatablePrint') : t('view.workspace');
  useEffect(() => { host.current?.querySelector('canvas')?.setAttribute('aria-label', label); }, [label]);
  let fallback = null;
  if (unavailable) fallback = <div className="view-fallback">{t('view.noWebGl')}</div>;
  return <div ref={host} className={`viewport ${props.kind}-viewport`}>
    {fallback}
    {props.kind === 'workspace' && <div ref={featureTooltip} className="feature-tooltip" role="tooltip" hidden />}
  </div>;
}
