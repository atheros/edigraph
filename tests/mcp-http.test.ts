import assert from 'node:assert/strict';
import test from 'node:test';
import { exampleProject, MAX_LAYER } from '../src/core/model.ts';
import { handleDesktopMcp, type DrawingStroke, type Editor } from '../src/mcp-desktop.ts';

const endpoint = 'http://127.0.0.1:31358/mcp';
const project = exampleProject();

test('Streamable HTTP initializes and routes stateless tool calls to the current editor', async () => {
  const strokes: DrawingStroke[] = [];
  const editor: Editor = {
    snapshot: () => ({ project, documentKey: 'example' }),
    markSaved: () => assert.fail('Unexpected save'),
    load: () => assert.fail('Unexpected load'),
    draw: stroke => strokes.push(stroke),
    print: () => assert.fail('Unexpected print request'),
  };

  async function send(method: string, params: object) {
    const response = await handleDesktopMcp({
      id: method,
      headers: [
        ['accept', 'application/json, text/event-stream'],
        ['content-type', 'application/json'],
        ['mcp-protocol-version', '2025-11-25'],
      ],
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method, params }),
    }, endpoint, editor);
    assert.equal(response.status, 200);
    assert.ok(!response.headers.some(([name]) => name === 'mcp-session-id'));
    const payload = response.body.split('\n').find(line => line.startsWith('data: '))?.slice(6) ?? response.body;
    const message = JSON.parse(payload);
    assert.ok(message.result, payload);
    return message.result;
  }

  const initialized = await send('initialize', {
    protocolVersion: '2025-11-25', capabilities: {}, clientInfo: { name: 'Edigraph integration test', version: '1' },
  });
  assert.equal(initialized.protocolVersion, '2025-11-25');

  const listing = await send('tools/list', {});
  assert.deepEqual(listing.tools.map((tool: { name: string }) => tool.name).sort(), [
    'draw_stroke', 'export_image', 'export_model', 'get_print_preview', 'get_project',
    'list_export_features', 'load_project', 'save_project',
  ]);
  assert.equal(listing.tools.find((tool: { name: string }) => tool.name === 'export_model').inputSchema.required.includes('projectPath'), false);

  const read = await send('tools/call', { name: 'get_project', arguments: { includeCells: true } });
  assert.equal(JSON.stringify(read.structuredContent.cells), JSON.stringify(project.cells));

  const draw = (z: number) => send('tools/call', {
    name: 'draw_stroke', arguments: { tool: 'deposit', color: '#AABBCC', points: [{ x: -1, y: 1, z }] },
  });
  assert.equal((await draw(MAX_LAYER)).isError, true);
  assert.deepEqual(strokes, []);
  assert.equal((await draw(MAX_LAYER - 1)).structuredContent.changedChunks, 1);
  assert.deepEqual(strokes, [{ tool: 'deposit', color: '#aabbcc', points: [{ x: -1, y: 1, z: MAX_LAYER - 1 }] }]);
});
