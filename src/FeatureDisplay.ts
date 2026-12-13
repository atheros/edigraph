import { BufferGeometry, DoubleSide, Group, LineBasicMaterial, LineLoop, Mesh, MeshBasicMaterial,
  Shape, ShapeGeometry, ShapePath, Path, Vector2, Vector3 } from 'three';
import { featureOutlines, type Polygon, type Position, type PrintFeature } from './core/features.ts';
import type { BackingOutline } from './core/print.ts';

function contains(polygon: Polygon, point: Position) {
  let inside = false;
  for (let i = 0, j = polygon.length - 1; i < polygon.length; j = i++) {
    const [x, y] = polygon[i];
    const [prevX, prevY] = polygon[j];
    if ((y > point.y) !== (prevY > point.y) && point.x < (prevX - x) * (point.y - y) / (prevY - y) + x) {
      inside = !inside;
    }
  }
  return inside;
}

export class FeatureDisplay {
  readonly group = new Group();
  private readonly markers = new Group();
  private readonly backing = new Mesh<BufferGeometry, MeshBasicMaterial>(
    new BufferGeometry(), new MeshBasicMaterial({ side: DoubleSide }),
  );
  private outline?: BackingOutline;
  private readonly outlines = new Map<PrintFeature, Polygon>();
  private cleanups: (() => void)[] = [];

  constructor() {
    this.group.add(this.backing, this.markers);
    this.backing.position.z = -0.008;
    this.backing.visible = false;
  }

  syncBacking(outline: BackingOutline | undefined, color: string) {
    this.backing.visible = Boolean(outline);
    this.backing.material.color.set(color);
    if (outline === this.outline) return;
    this.outline = outline;
    this.backing.geometry.dispose();
    if (!outline) { this.backing.geometry = new BufferGeometry(); return; }
    const path = new ShapePath();
    for (const [first, ...rest] of outline.contours) {
      if (!first) continue;
      path.moveTo(...first);
      for (const point of rest) path.lineTo(...point);
    }
    this.backing.position.set(outline.origin[0], outline.origin[1], -0.008);
    this.backing.geometry = new ShapeGeometry(path.toShapes());
  }

  sync(features: readonly PrintFeature[], selected: string | undefined, invalidId: string | undefined,
    colors: { hover: string; featureError: string }) {
    this.clearMarkers();
    for (const feature of features) {
      const { outer, hole } = featureOutlines(feature, [feature.x, feature.y]);
      this.outlines.set(feature, outer);
      const marker = new Group();
      marker.position.set(feature.x, feature.y, 0);
      const active = feature.id === selected;
      const invalid = feature.id === invalidId;
      let ink = '#26b9cf';
      if (active) ink = colors.hover;
      if (invalid) ink = colors.featureError;
      const shape = new Shape(outer.map(([x, y]) => new Vector2(x, y)));
      if (hole) shape.holes.push(new Path(hole.map(([x, y]) => new Vector2(x, y))));
      const fill = new Mesh(new ShapeGeometry(shape), new MeshBasicMaterial({
        color: ink, side: DoubleSide, depthTest: false, depthWrite: false, transparent: true, opacity: active || invalid ? 0.42 : 0.2,
      }));
      fill.renderOrder = invalid ? 12 : 10;
      marker.add(fill);
      this.cleanups.push(() => { fill.geometry.dispose(); fill.material.dispose(); });
      for (const polygon of hole ? [outer, hole] : [outer]) {
        const geometry = new BufferGeometry().setFromPoints(polygon.map(([x, y]) => new Vector3(x, y, 0)));
        const material = new LineBasicMaterial({ color: ink, depthTest: false, depthWrite: false,
          transparent: true, opacity: active || invalid ? 1 : 0.8 });
        const line = new LineLoop(geometry, material);
        line.renderOrder = invalid ? 13 : 11;
        marker.add(line);
        this.cleanups.push(() => { geometry.dispose(); material.dispose(); });
      }
      this.markers.add(marker);
    }
  }

  pick(point: Position, id?: string) {
    for (const [feature, outline] of [...this.outlines].reverse()) {
      if (id !== undefined && feature.id !== id) continue;
      if (contains(outline, { x: point.x - feature.x, y: point.y - feature.y })) return feature;
    }
  }

  private clearMarkers() {
    for (const cleanup of this.cleanups) cleanup();
    this.cleanups = [];
    this.outlines.clear();
    this.markers.clear();
  }

  dispose() {
    this.clearMarkers();
    this.backing.geometry.dispose();
    this.backing.material.dispose();
  }
}
