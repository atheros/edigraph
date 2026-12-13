import { DiagnosticError } from '../core/diagnostics.ts';
import { Box3, Mesh, MOUSE, OrthographicCamera, Scene, Vector3, WebGLRenderer } from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import type { PrintMesh } from '../core/print.ts';
import { lightModel, modelGeometry, modelMaterial } from '../modelScene.ts';

export const MAX_PREVIEW_SIDE = 8192;
export const MAX_PREVIEW_PIXELS = 32 * 1024 * 1024;
export type PreviewImageFormat = 'image/png' | 'image/jpeg';

export function createCaptureView(canvas: HTMLCanvasElement, guide: HTMLElement, mesh: PrintMesh, initialAspect: number) {
  const renderer = new WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance' });
  renderer.setClearColor(0xf4f4f5);
  const gl = renderer.getContext();
  const viewportLimits: Int32Array = gl.getParameter(gl.MAX_VIEWPORT_DIMS);
  const renderbufferLimit: number = gl.getParameter(gl.MAX_RENDERBUFFER_SIZE);
  const maxSide = Math.min(MAX_PREVIEW_SIDE, renderbufferLimit, viewportLimits[0], viewportLimits[1]);

  const scene = new Scene();
  const material = modelMaterial();
  const geometry = modelGeometry(mesh);
  scene.add(new Mesh(geometry, material));
  lightModel(scene);

  const bounds = new Box3(new Vector3(...mesh.min), new Vector3(...mesh.max));
  const center = bounds.getCenter(new Vector3());
  const distance = Math.max(100, bounds.getSize(new Vector3()).length() * 2);
  const camera = new OrthographicCamera(-1, 1, 1, -1, 0.01, distance * 4);
  camera.up.set(0, 0, 1);
  camera.position.copy(center).addScaledVector(new Vector3(0.35, -0.52, 0.78).normalize(), distance);
  const controls = new OrbitControls(camera, canvas);
  controls.target.copy(center);
  controls.mouseButtons.MIDDLE = MOUSE.PAN;
  controls.minZoom = 0.02;
  controls.maxZoom = 100;
  controls.listenToKeyEvents(canvas);

  let aspect = initialAspect;
  let span = 1;
  let frame = 0;
  function invalidate() {
    if (frame) return;
    frame = requestAnimationFrame(() => {
      frame = 0;
      renderer.render(scene, camera);
    });
  }
  function setProjection(width: number, height: number) {
    camera.right = width / 2;
    camera.left = -camera.right;
    camera.top = height / 2;
    camera.bottom = -camera.top;
    camera.updateProjectionMatrix();
  }
  function syncPreviewProjection() {
    const viewport = canvas.getBoundingClientRect();
    const frame = guide.getBoundingClientRect();
    // Measure the longer frame edge so extreme aspect ratios also work with subpixel sizing.
    const frameHeight = aspect >= 1 ? frame.width / aspect : frame.height;
    if (!frameHeight) return;
    const worldPerPixel = span * Math.max(1, 1 / aspect) / frameHeight;
    setProjection(viewport.width * worldPerPixel, viewport.height * worldPerPixel);
    invalidate();
  }
  function setAspect(next: number) {
    aspect = next;
    syncPreviewProjection();
  }
  function fit() {
    camera.position.add(center).sub(controls.target);
    controls.target.copy(center);
    camera.zoom = 1;
    controls.update();
    camera.updateMatrixWorld();
    const visible = bounds.clone().applyMatrix4(camera.matrixWorldInverse).getSize(new Vector3());
    span = Math.max(visible.x / Math.max(1, aspect), visible.y / Math.max(1, 1 / aspect)) * 1.18;
    syncPreviewProjection();
  }
  function resizePreview() {
    const { width, height } = canvas.getBoundingClientRect();
    const scale = Math.min(devicePixelRatio || 1, 2);
    // Keep the interactive buffer tied to the on-screen viewport, even for large exports.
    renderer.setSize(Math.max(1, Math.round(width * scale)), Math.max(1, Math.round(height * scale)), false);
    syncPreviewProjection();
  }
  async function capture(width: number, height: number, format: PreviewImageFormat) {
    try {
      renderer.setSize(width, height, false);
      if (gl.drawingBufferWidth !== width || gl.drawingBufferHeight !== height || gl.isContextLost()) {
        throw new DiagnosticError('diagnostic.previewRender');
      }
      setProjection(span * Math.max(1, aspect), span * Math.max(1, 1 / aspect));
      renderer.render(scene, camera);
      // toBlob snapshots the rendered frame before the interactive buffer is restored.
      return new Promise<Blob>((resolve, reject) => canvas.toBlob(blob => {
        if (blob?.type === format) resolve(blob);
        else reject(new DiagnosticError('diagnostic.previewEncode'));
      }, format, 0.95));
    } finally { resizePreview(); }
  }

  controls.addEventListener('change', invalidate);
  const observer = new ResizeObserver(resizePreview);
  observer.observe(canvas);
  resizePreview();
  fit();
  return { maxSide, fit, setAspect, capture, dispose() {
    observer.disconnect();
    cancelAnimationFrame(frame);
    controls.dispose();
    geometry.dispose();
    material.dispose();
    renderer.dispose();
  } };
}
