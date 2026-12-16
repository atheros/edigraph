import assert from 'node:assert/strict';
import test from 'node:test';
import { exampleProject } from '../src/core/model.ts';
import { clearRecovery, readRecovery, writeRecovery } from '../src/projectRecovery.ts';

test('clearing recovery waits for an autosave already writing', async context => {
  const project = exampleProject();
  const writing = Promise.withResolvers<void>();
  const finishWrite = Promise.withResolvers<void>();
  let recoveryFile: string | null = null;
  Object.assign(globalThis, {
    isTauri: true,
    window: {
      __TAURI_INTERNALS__: {
        async invoke(command: string, bytes: Uint8Array) {
          if (command === 'read_project_recovery') return recoveryFile;
          if (command === 'clear_project_recovery') {
            recoveryFile = null;
            return;
          }
          assert.equal(command, 'write_project_recovery');
          writing.resolve();
          await finishWrite.promise;
          recoveryFile = new TextDecoder().decode(bytes);
        },
      },
    },
  });
  context.after(() => {
    Reflect.deleteProperty(globalThis, 'window');
    Reflect.deleteProperty(globalThis, 'isTauri');
  });

  const autosave = writeRecovery(project);
  await writing.promise;
  const discard = clearRecovery();
  finishWrite.resolve();

  await Promise.all([autosave, discard]);
  assert.equal(await readRecovery(), undefined);
  await writeRecovery(project, 'C:/Models/Tree.edigraph');
  const restored = await readRecovery();
  assert.equal(restored?.source, 'C:/Models/Tree.edigraph');
  assert.equal(restored?.project.name, project.name);
  assert.ok(!('recoverySource' in restored!.project));
  recoveryFile = JSON.stringify(project);
  const legacy = await readRecovery();
  assert.equal(legacy?.source, undefined);
  assert.equal(legacy?.project.name, project.name);
});
