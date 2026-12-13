import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createInterface } from 'node:readline';
import test from 'node:test';
import { fileURLToPath } from 'node:url';
import { readProject } from '../src/core/model.ts';

test('stdio keeps a document for editing, preview, export, and save', { timeout: 30000 }, async () => {
  const folder = await mkdtemp(join(tmpdir(), 'edigraph-mcp-'));
  const child = spawn(process.execPath, [fileURLToPath(new URL('../src/mcp.ts', import.meta.url))], {
    stdio: ['pipe', 'pipe', 'pipe'],
  });
  const lines = createInterface({ input: child.stdout })[Symbol.asyncIterator]();
  const closed = new Promise(resolve => child.once('close', resolve));
  let diagnostics = '';
  child.stderr.setEncoding('utf8').on('data', data => { diagnostics += data; });
  let requestId = 0;
  async function send(method: string, params: object) {
    const id = ++requestId;
    child.stdin.write(JSON.stringify({ jsonrpc: '2.0', id, method, params }) + '\n');
    const line = await lines.next();
    assert.ok(!line.done, diagnostics);
    const response = JSON.parse(line.value);
    assert.equal(response.id, id);
    assert.ok(response.result, line.value);
    return response.result;
  }
  async function call(name: string, args: object = {}) {
    return send('tools/call', { name, arguments: args });
  }
  async function run(name: string, args: object = {}) {
    const reply = await call(name, args);
    assert.equal(reply.isError, undefined, JSON.stringify(reply.content));
    return reply.structuredContent;
  }

  try {
    await send('initialize', { protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'test', version: '1' } });
    child.stdin.write('{"jsonrpc":"2.0","method":"notifications/initialized"}\n');
    const listing = await send('tools/list', {});
    for (const name of ['edit_palette', 'edit_selection']) {
      assert.equal(listing.tools.find((tool: { name: string }) => tool.name === name).inputSchema.type, 'object');
    }

    await run('new_project', { name: 'Relief' });
    await run('update_project', { profile: { pitch: 10 } });
    const p = { x: -1, y: 0, z: 1 };
    await run('edit_palette', { action: 'add', swatch: { color: '#aabbcc', name: 'Custom' } });
    assert.equal((await run('draw_stroke', { tool: 'deposit', points: [p], color: '#AABBCC' })).changedChunks, 1);
    assert.equal((await run('pick_color', p)).color, '#aabbcc');
    const { spans } = await run('select_voxels', { tool: 'box-select', points: [{ x: -1, y: 0 }], z: 1 });
    await run('edit_selection', { action: 'paste', spans, offset: { x: 1, y: 0, z: 0 } });
    assert.equal((await run('get_project')).columnCount, 2);

    const magnet = { kind: 'magnet', shape: 'round', x: -5, y: 5, diameter: 3, depth: 1 };
    const loop = { kind: 'keychain', shape: 'slot', x: 5, y: 12.5, diameter: 2, frame: 1, length: 4 };
    const pocket = (await run('set_print_feature', { feature: magnet })).feature;
    const attachment = (await run('set_print_feature', { feature: loop })).feature;
    await run('set_print_feature', { id: pocket.id, feature: { ...magnet, diameter: 4 } });
    await run('set_print_feature', { id: attachment.id, feature: { ...loop, length: 5 } });
    assert.equal((await run('undo')).changed, true);
    assert.equal((await run('get_project')).features.find(({ id }: { id: string }) => id === attachment.id).length, 4);
    assert.equal((await run('redo')).changed, true);
    await run('remove_print_feature', { id: pocket.id });
    await run('undo');
    assert.equal((await run('get_project')).features.find(({ id }: { id: string }) => id === pocket.id).diameter, 4);
    assert.equal((await call('new_project')).isError, true);

    const preview = await run('get_print_preview', { includeMesh: true });
    assert.equal(preview.units, 'mm');
    assert.ok(preview.triangleCount > 0);
    assert.equal(preview.mesh.indices.length, preview.triangleCount * 3);
    assert.equal(preview.mesh.colors.length, preview.triangleCount);
    assert.ok(preview.mesh.positions.length > 0);
    const path = join(folder, 'relief.edigraph');
    await run('save_project', { outputPath: path });
    assert.equal((await run('get_project')).dirty, false);
    const saved = readProject(await readFile(path, 'utf8'));
    assert.equal(saved.features?.find(({ id }) => id === attachment.id)?.shape, 'slot');
    assert.equal(saved.cells.length, 2);
    assert.equal((await call('save_project', { outputPath: path })).isError, true);

    await run('new_project');
    await run('load_project', { projectPath: path });
    assert.equal((await run('get_project')).name, 'Relief');
    assert.equal((await run('get_project')).canUndo, false);
    assert.equal((await run('get_print_preview')).triangleCount, preview.triangleCount);
    const outputPath = join(folder, 'relief.stl');
    await run('export_model', { outputPath, format: 'stl' });
    assert.ok((await readFile(outputPath)).byteLength > 84);
    const imagePath = join(folder, 'relief.png');
    await run('export_image', { projectPath: path, outputPath: imagePath, format: 'rgba-png' });
    assert.equal((await readFile(imagePath)).toString('ascii', 1, 4), 'PNG');
    for (const format of ['color-jpeg', 'height-jpeg']) {
      const outputPath = join(folder, `${format}.jpg`);
      await run('export_image', { outputPath, format });
      assert.deepEqual((await readFile(outputPath)).subarray(0, 2), Buffer.from([0xff, 0xd8]));
    }
  } finally {
    child.stdin.end();
    child.kill();
    await closed;
    await rm(folder, { recursive: true, force: true });
  }
});
