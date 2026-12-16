import assert from 'node:assert/strict';
import test from 'node:test';
import { strFromU8, unzipSync } from 'fflate';
import { DEFAULT_PROFILE, exampleProject, type Project } from '../src/core/model.ts';
import { buildPrintMesh } from '../src/core/print.ts';
import { encodeExport, prepareExport } from '../src/exporters/export.ts';
import { exportProject } from '../src/exporters/project-export.ts';
import { column } from './fixtures.ts';

test('multi-extruder 3MF is the default and keeps parts aligned with their matching filament assignments', async () => {
  const { cells, profile } = exampleProject();
  const options = { format: '3mf' } as const;
  const selection = prepareExport(Boolean(cells.length), profile, [], options);
  const mesh = await buildPrintMesh(cells, selection.profile, undefined, selection.includeParts, selection.features, selection.voxels);
  const parts = mesh.parts;
  assert.ok(parts && parts.length > 1);

  const files = unzipSync(encodeExport(mesh, 'Tree & ornaments', [{ color: '#eb404b', name: 'Matte & "Red"' }], options));
  const model = strFromU8(files['3D/3dmodel.model']);
  const config = strFromU8(files['Metadata/model_settings.config']);
  const settings = JSON.parse(strFromU8(files['Metadata/project_settings.config']));
  const assemblyId = parts.length + 1;

  assert.match(model, /unit="millimeter"/);
  assert.deepEqual([...model.matchAll(/<item objectid="(\d+)"\/>/g)].map(match => Number(match[1])), [assemblyId]);
  assert.ok(model.includes(`<object id="${assemblyId}" type="model" name="Tree &amp; ornaments"><components>`));
  const meshes = [...model.matchAll(/<object id="(\d+)"[^>]*><mesh>(.*?)<\/mesh><\/object>/g)];
  const components = [...model.matchAll(/<component objectid="(\d+)"\/>/g)].map(match => Number(match[1]));
  const assignments = [...config.matchAll(/<part id="(\d+)" subtype="normal_part"><metadata key="name" value="([^"]*)"\/><metadata key="extruder" value="(\d+)"\/>/g)];
  assert.equal(meshes.length, parts.length);
  assert.equal(components.length, parts.length);
  assert.equal(assignments.length, parts.length);
  assert.ok(config.includes(`<metadata key="object_id" value="${assemblyId}"/>`));
  assert.equal(settings.filament_colour.length, parts.length);
  assert.equal(settings.filament_settings_id.length, parts.length);

  for (const [index, part] of parts.entries()) {
    const [, id, name, extruder] = assignments[index];
    const slot = index + 1;
    const color = settings.filament_colour[slot - 1];
    assert.deepEqual([Number(id), Number(extruder), Number(meshes[index][1]), components[index]], [slot, slot, slot, slot]);
    if (part.kind === 'base') {
      assert.equal(color, '#000000');
      assert.equal(name, 'Base');
    } else {
      assert.equal(Number.parseInt(color.slice(1), 16), part.color);
      assert.equal(name, part.color === 0xeb404b ? 'Matte &amp; &quot;Red&quot;' : color);
    }
    assert.equal(settings.filament_diameter[index], '1.75');
    assert.equal(settings.filament_is_support[index], '0');

    const geometry = meshes[index][2];
    const positions = [...geometry.matchAll(/<vertex x="([^"]+)" y="([^"]+)" z="([^"]+)"\/>/g)]
      .flatMap(match => match.slice(1).map(Number));
    const indices = [...geometry.matchAll(/<triangle v1="(\d+)" v2="(\d+)" v3="(\d+)"\/>/g)]
      .flatMap(match => match.slice(1).map(Number));
    assert.deepEqual(positions, Array.from(part.positions, (value, axis) => value - mesh.min[axis % 3]));
    assert.deepEqual(indices, Array.from(part.indices));
  }
});

test('black artwork and a black base have independent filament slots only when included', async () => {
  const black = '#000000';
  const project: Project = {
    version: 1, name: 'Badge', palette: [black], paletteNames: { [black]: 'Ink' },
    profile: { ...DEFAULT_PROFILE, baseColor: black }, cells: [column(0, 0, black)],
  };
  for (const [features, names] of [
    [{}, ['Base', 'Ink']],
    [{ base: false }, ['Ink']],
    [{ voxels: false }, ['Base']],
  ] as const) {
    const { bytes } = await exportProject(project, { format: '3mf', features });
    const files = unzipSync(bytes);
    const model = strFromU8(files['3D/3dmodel.model']);
    const config = strFromU8(files['Metadata/model_settings.config']);
    const settings = JSON.parse(strFromU8(files['Metadata/project_settings.config']));
    assert.deepEqual(settings.filament_colour, names.map(() => black));
    for (const [index, name] of names.entries()) {
      const slot = index + 1;
      assert.ok(model.includes(`<object id="${slot}" type="model" name="${name}"><mesh>`));
      assert.ok(config.includes(`<part id="${slot}" subtype="normal_part"><metadata key="name" value="${name}"/><metadata key="extruder" value="${slot}"/>`));
    }
  }
});
