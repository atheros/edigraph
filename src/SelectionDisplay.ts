import {
  BoxGeometry, BufferAttribute, BufferGeometry, Color, EdgesGeometry, Group, InstancedMesh,
  LineBasicMaterial, LineLoop, LineSegments, Matrix4, MeshBasicMaterial,
} from 'three';
import { height, type VoxelSpan } from './core/model.ts';
import type { SelectionOverlay, SelectionShape } from './core/selection.ts';

/** Renders selection feedback separately from the worker-built project meshes. */
export class SelectionDisplay {
  readonly group = new Group();
  private readonly translated = new Group();
  private readonly lines = new LineBasicMaterial({ transparent: true, depthTest: false, depthWrite: false });
  private readonly fill = new MeshBasicMaterial({ transparent: true, opacity: 0.6, depthTest: false, depthWrite: false });
  private readonly box = new BoxGeometry(1, 1, 1);
  private readonly outline = new LineSegments(new BufferGeometry(), this.lines);
  private readonly trace = new LineLoop(new BufferGeometry(), this.lines);
  private ghost?: InstancedMesh;
  private spans?: readonly VoxelSpan[];
  private shape?: SelectionShape;
  private pitch = 0;
  private layer = 0;
  private limit = 0;
  private floating = false;

  constructor() {
    this.group.add(this.translated, this.trace);
    this.translated.add(this.outline);
    this.outline.renderOrder = 8;
    this.trace.renderOrder = 9;
    this.outline.frustumCulled = false;
    this.trace.frustumCulled = false;
  }

  sync(overlay: SelectionOverlay | undefined, pitch: number, layer: number, activeLayer: number | null, color: string) {
    this.group.visible = Boolean(overlay);
    if (!overlay) return;
    this.lines.color.set(color);
    const { spans, offset, floating, shape } = overlay;
    const limit = floating ? Infinity : activeLayer ?? Infinity;
    const resized = this.pitch !== pitch || this.layer !== layer;
    if (resized || spans !== this.spans || floating !== this.floating || limit !== this.limit) {
      this.rebuildSpans(spans, pitch, layer, limit, floating);
      this.spans = spans;
      this.limit = limit;
      this.floating = floating;
    }
    if (resized || shape !== this.shape) this.rebuildTrace(shape, pitch, layer);
    this.shape = shape;
    this.pitch = pitch;
    this.layer = layer;
    this.translated.position.set(offset.x * pitch, offset.y * pitch, offset.z * layer);
    this.translated.visible = !shape && spans.length > 0;
  }

  private rebuildSpans(spans: readonly VoxelSpan[], pitch: number, layer: number, limit: number, floating: boolean) {
    this.outline.geometry.dispose();
    this.ghost?.removeFromParent();
    this.ghost?.dispose();
    this.ghost = undefined;
    const edges = new EdgesGeometry(this.box);
    const corners = edges.getAttribute('position');
    const vertices: number[] = [];
    const originX = spans[0]?.x ?? 0;
    const originY = spans[0]?.y ?? 0;
    const matrix = new Matrix4();
    const color = new Color();
    if (floating && spans.length) {
      this.ghost = new InstancedMesh(this.box, this.fill, spans.reduce((total, span) => total + span.runs.length, 0));
      this.ghost.renderOrder = 7;
      this.ghost.frustumCulled = false;
      this.ghost.position.set(originX * pitch, originY * pitch, 0);
      this.translated.add(this.ghost);
    }
    let index = 0;
    for (const span of spans) {
      const top = Math.min(limit, span.z + height(span.runs));
      if (top <= span.z) continue;
      const x = (span.x - originX + 0.5) * pitch;
      const y = (span.y - originY + 0.5) * pitch;
      for (let i = 0; i < corners.count; i++) {
        vertices.push(x + corners.getX(i) * pitch, y + corners.getY(i) * pitch,
          ((span.z + top) / 2 + corners.getZ(i) * (top - span.z)) * layer);
      }
      if (this.ghost) {
        let z = span.z;
        for (const run of span.runs) {
          matrix.makeScale(pitch, pitch, run.count * layer).setPosition(x, y, (z + run.count / 2) * layer);
          this.ghost.setMatrixAt(index, matrix);
          this.ghost.setColorAt(index++, color.set(run.color));
          z += run.count;
        }
      }
    }
    edges.dispose();
    this.outline.position.set(originX * pitch, originY * pitch, 0);
    this.outline.geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(Float32Array.from(vertices), 3));
  }

  private rebuildTrace(shape: SelectionShape | undefined, pitch: number, layer: number) {
    this.trace.visible = Boolean(shape);
    if (!shape?.points.length) return;
    const first = shape.points[0];
    let points = shape.points.map(({ x, y }) => [x - first.x + 0.5, y - first.y + 0.5]);
    if (shape.tool === 'box-select' || points.length === 1) {
      const last = shape.points.at(-1)!;
      const x = last.x - first.x;
      const y = last.y - first.y;
      points = [[Math.min(0, x), Math.min(0, y)], [Math.max(0, x) + 1, Math.min(0, y)],
        [Math.max(0, x) + 1, Math.max(0, y) + 1], [Math.min(0, x), Math.max(0, y) + 1]];
    }
    this.trace.position.set(first.x * pitch, first.y * pitch, (shape.z + 1) * layer);
    this.trace.geometry.dispose();
    this.trace.geometry = new BufferGeometry().setAttribute('position',
      new BufferAttribute(Float32Array.from(points.flatMap(([x, y]) => [x * pitch, y * pitch, 0])), 3));
  }

  dispose() {
    this.ghost?.dispose();
    this.outline.geometry.dispose();
    this.trace.geometry.dispose();
    this.box.dispose();
    this.lines.dispose();
    this.fill.dispose();
  }
}
