import assert from 'node:assert/strict';
import test from 'node:test';
import { openProject, saveProjectFile, type ProjectFile } from '../src/files.ts';

test('desktop Save reuses the active path and hash, Save As chooses a new destination, cancel never writes', async context => {
  const paths = ['C:/Śnieg 1.edigraph', 'C:/Copy.edigraph'];
  const dialogs: string[] = [];
  const writes: [string, string | undefined][] = [];
  const bytes = new TextEncoder().encode('test');
  const bridge = {
    async invoke(command: string, args: { options: { defaultPath: string }; path: string }, options: { headers: Record<string, string> }) {
      if (command === 'plugin:dialog|open') return paths[0];
      if (command === 'read_project_file') {
        assert.equal(args.path, paths[0]);
        return ['test', 'disk'];
      }
      if (command === 'plugin:dialog|save') {
        dialogs.push(args.options.defaultPath);
        return paths[dialogs.length - 1] ?? null;
      }
      assert.equal(command, 'write_project_file');
      assert.deepEqual(args, bytes);
      writes.push([decodeURIComponent(options.headers['x-edigraph-path']), options.headers['x-edigraph-hash']]);
      return String(writes.length);
    },
  };
  Object.assign(globalThis, { isTauri: true, window: { __TAURI_INTERNALS__: bridge } });
  context.after(() => {
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'isTauri');
  });
  async function save(file?: ProjectFile, as = false) {
    const result = await saveProjectFile(bytes, 'Untitled.edigraph', file, as, 'Edigraph');
    assert.ok(result && 'file' in result);
    return result.file;
  }
  const created = await save();
  const updated = await save(created);
  const copy = await save(updated, true);
  assert.equal(await saveProjectFile(bytes, 'Other.edigraph', copy, true, 'Edigraph'), null);
  await save(copy);
  const opened = await openProject('Edigraph');
  assert.ok(opened);
  await save(opened.file);
  assert.deepEqual(dialogs, ['Untitled.edigraph', paths[0], paths[1]]);
  assert.deepEqual(writes, [[paths[0], undefined], [paths[0], '1'], [paths[1], undefined], [paths[1], '3'], [paths[0], 'disk']]);
});
