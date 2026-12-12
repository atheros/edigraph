import {
  BufferGeometry, DoubleSide, LineBasicMaterial, LineLoop, Mesh, MeshBasicMaterial, OrthographicCamera,
  PlaneGeometry, SRGBColorSpace, Texture, Vector3,
} from 'three';
import type { ReferenceImage } from './referenceImage.ts';

const corners = [
  { x: -1, y: 1 }, { x: 1, y: 1 }, { x: 1, y: -1 }, { x: -1, y: -1 },
];
const resizeCursors = ['ew-resize', 'nwse-resize', 'ns-resize', 'nesw-resize'];

export class ReferenceImageDisplay {
  readonly mesh = new Mesh(new PlaneGeometry(1, 1), new MeshBasicMaterial({
    side: DoubleSide, transparent: true, depthWrite: false,
  }));
  private readonly outline = new LineLoop(
    new BufferGeometry().setFromPoints(corners.map(({ x, y }) => new Vector3(x / 2, y / 2, 0))),
    new LineBasicMaterial({ transparent: true, depthTest: false, depthWrite: false }),
  );
  private readonly overlay = document.createElement('div');
  private readonly handles = corners.map(() => document.createElement('span'));
  private readonly projected = corners.map(() => new Vector3());

  constructor(host: HTMLElement) {
    this.mesh.visible = false;
    this.outline.renderOrder = 11;
    this.mesh.add(this.outline);
    this.overlay.className = 'reference-handles';
    this.overlay.hidden = true;
    this.overlay.setAttribute('aria-hidden', 'true');
    this.overlay.append(...this.handles);
    host.append(this.overlay);
  }

  sync(image: ReferenceImage | undefined, z: number, above: boolean, editing: boolean, color: string) {
    const { material } = this.mesh;
    if (material.map?.image !== image?.image) {
      material.map?.dispose();
      material.map = null;
      if (image) {
        material.map = new Texture(image.image);
        material.map.colorSpace = SRGBColorSpace;
        material.map.needsUpdate = true;
      }
      material.needsUpdate = true;
    }
    this.mesh.visible = Boolean(image);
    this.outline.visible = Boolean(image) && editing;
    this.overlay.hidden = !this.outline.visible;
    if (!image) return;

    this.mesh.position.set(image.x, image.y, z);
    this.mesh.scale.set(image.width, image.height, 1);
    this.mesh.renderOrder = above ? 1 : -1;
    material.opacity = image.opacity / 100;
    this.outline.material.color.set(color);
  }

  projectHandles(camera: OrthographicCamera, width: number, height: number) {
    if (this.overlay.hidden) return;
    const { position, scale } = this.mesh;
    corners.forEach((corner, index) => {
      const point = this.projected[index].set(position.x + corner.x * scale.x / 2,
        position.y + corner.y * scale.y / 2, position.z).project(camera);
      point.x = (point.x + 1) * width / 2;
      point.y = (1 - point.y) * height / 2;
      this.handles[index].style.transform = `translate(${point.x}px, ${point.y}px) translate(-50%, -50%)`;
    });
  }

  cornerAt(x: number, y: number) {
    if (this.overlay.hidden) return;
    let index = -1;
    let nearest = 10;
    this.projected.forEach((point, candidate) => {
      const distance = Math.hypot(point.x - x, point.y - y);
      if (distance < nearest) {
        index = candidate;
        nearest = distance;
      }
    });
    if (index < 0) return;
    const point = this.projected[index];
    const opposite = this.projected[(index + 2) % corners.length];
    const dx = point.x - opposite.x;
    const dy = point.y - opposite.y;
    const length = Math.hypot(dx, dy);
    if (length < 1) return;
    const angle = Math.round(Math.atan2(dy, dx) / (Math.PI / 4));
    const cursor = resizeCursors[(angle + resizeCursors.length) % resizeCursors.length];
    return { ...corners[index], dx, dy, length, cursor };
  }

  dispose() {
    this.mesh.geometry.dispose();
    this.mesh.material.map?.dispose();
    this.mesh.material.dispose();
    this.outline.geometry.dispose();
    this.outline.material.dispose();
    this.overlay.remove();
  }
}
