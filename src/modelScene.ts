import {
  AmbientLight, BufferAttribute, BufferGeometry, Color, DirectionalLight, MeshStandardMaterial, SRGBColorSpace, type Scene,
} from 'three';
import type { DisplayMesh } from './core/edit-mesh.ts';
import type { PrintMesh } from './core/print.ts';

export function modelGeometry(data: DisplayMesh | PrintMesh) {
  let positions: Float32Array;
  if ('indices' in data) {
    positions = new Float32Array(data.indices.length * 3);
    for (let i = 0; i < data.indices.length; i++) {
      const source = data.indices[i] * 3;
      for (let axis = 0; axis < 3; axis++) positions[i * 3 + axis] = data.positions[source + axis];
    }
  } else positions = data.positions;
  const colors = new Float32Array(positions.length);
  const ink = new Color();
  for (let i = 0; i < data.colors.length; i++) {
    ink.setHex(data.colors[i], SRGBColorSpace);
    for (let corner = 0; corner < 3; corner++) colors.set([ink.r, ink.g, ink.b], i * 9 + corner * 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  geometry.setAttribute('color', new BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export function modelMaterial() {
  return new MeshStandardMaterial({ vertexColors: true, roughness: 0.78, metalness: 0.02 });
}

export function lightModel(scene: Scene) {
  const light = new DirectionalLight(0xfffcf4, 2.0);
  light.position.set(-35, -45, 80);
  const rim = new DirectionalLight(0xd9c8ff, 0.65);
  rim.position.set(45, 55, 25);
  scene.add(new AmbientLight(0xfff6f7, 1.75), light, rim);
}
