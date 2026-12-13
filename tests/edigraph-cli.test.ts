import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { strFromU8, unzipSync } from 'fflate';
import { DEFAULT_PROFILE, writeProject } from '../src/core/model.ts';
import { column, green } from './fixtures.ts';

const cli = fileURLToPath(new URL('../src/edigraph-cli.ts', import.meta.url));

test('CLI lists feature IDs and exports STL and 3MF from a saved project', async t => {
  const cwd = await mkdtemp(join(tmpdir(), 'edigraph-cli-'));
  t.after(() => rm(cwd, { recursive: true, force: true }));
  const run = (...args: string[]) => spawnSync(process.execPath, [cli, ...args], { cwd, encoding: 'utf8' });
  const projectPath = 'sample relief.edigraph';
  await writeFile(join(cwd, projectPath), writeProject({
    version: 1, name: 'Sample relief', palette: [green], profile: { ...DEFAULT_PROFILE, pitch: 10 },
    cells: [column(-1, 0, green), column(0, 0, green)],
    features: [
      { kind: 'magnet', shape: 'round', id: 'pocket', x: -5, y: 5, diameter: 3, depth: 1 },
      { kind: 'keychain', shape: 'slot', id: 'attachment', x: 5, y: 12.5, diameter: 2, frame: 1, length: 4 },
    ],
  }));

  const listing = run('list-features', projectPath);
  assert.equal(listing.status, 0, listing.stderr);
  const { model, magnets, loops } = JSON.parse(listing.stdout);
  assert.deepEqual(model, { base: true, voxels: true });
  assert.deepEqual(magnets.map(({ id }: { id: string }) => id), ['pocket']);
  assert.deepEqual(loops.map(({ id }: { id: string }) => id), ['attachment']);

  const stl = run('export', projectPath, 'relief.STL', '--units', 'in', '--no-base');
  assert.equal(stl.status, 0, stl.stderr);
  const stlPath = join(cwd, 'relief.STL');
  const binary = await readFile(stlPath);
  assert.match(binary.toString('ascii', 0, 80), /coordinates in inches/);
  const triangles = binary.readUInt32LE(80);
  assert.ok(triangles > 0);
  assert.equal(binary.length, 84 + 50 * triangles);

  const threeMf = run('export', projectPath, 'base.3mf', '--profile', 'basic', '--no-voxels', '--no-loops', '--magnet', 'pocket');
  assert.equal(threeMf.status, 0, threeMf.stderr);
  const xml = strFromU8(unzipSync(await readFile(join(cwd, 'base.3mf')))['3D/3dmodel.model']);
  assert.match(xml, /unit="millimeter"/);
  assert.match(xml, /<m:colorgroup/);
  assert.match(xml, /z="1"/);
  assert.doesNotMatch(xml, new RegExp(green, 'i'));

  const incompatible = run('export', projectPath, 'invalid.stl', '--profile', 'basic');
  assert.equal(incompatible.status, 1);
  assert.match(incompatible.stderr, /require 3MF/);
  const unknownFeature = run('export', projectPath, 'invalid.stl', '--magnet', 'missing');
  assert.equal(unknownFeature.status, 1);
  assert.match(unknownFeature.stderr, /Unknown or unavailable magnet hole/);
  await assert.rejects(readFile(join(cwd, 'invalid.stl')), { code: 'ENOENT' });

  const overwrite = run('export', projectPath, 'relief.STL');
  assert.equal(overwrite.status, 1);
  assert.match(overwrite.stderr, /EEXIST/);
  assert.deepEqual(await readFile(stlPath), binary);
});
