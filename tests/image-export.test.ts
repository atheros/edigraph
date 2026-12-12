import assert from 'node:assert/strict';
import { test } from 'node:test';
import { crc32, inflateSync } from 'node:zlib';
import type { Cell, Color } from '../src/core/model.ts';
import { encodeImageMap } from '../src/exporters/image.ts';

function decodePng(bytes: Uint8Array) {
  const png = Buffer.from(bytes);
  assert.deepEqual([...png.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10]);
  const chunks = new Map<string, Buffer>();
  for (let offset = 8; offset < png.length;) {
    const end = offset + 8 + png.readUInt32BE(offset);
    assert.equal(png.readUInt32BE(end), crc32(png.subarray(offset + 4, end)));
    chunks.set(png.toString('ascii', offset + 4, offset + 8), png.subarray(offset + 8, end));
    offset = end + 4;
  }
  const header = chunks.get('IHDR')!;
  return {
    width: header.readUInt32BE(0), rows: header.readUInt32BE(4), depth: header[8], type: header[9],
    palette: chunks.get('PLTE'), alpha: chunks.get('tRNS'), pixels: [...inflateSync(chunks.get('IDAT')!)],
  };
}

const red = '#aa1234';
const green = '#567800';
const cells: Cell[] = [
  { x: -3, y: -2, runs: [{ count: 65534, color: green }, { count: 1, color: red }] },
  { x: -2, y: -1, runs: [{ count: 1, color: green }] },
];

test('flat maps align across signed coordinates and preserve exact color, transparency, and heights', () => {
  const indexed = decodePng(encodeImageMap(cells, 'indexed-png', [red, green]));
  assert.deepEqual([indexed.width, indexed.rows, indexed.depth, indexed.type], [2, 2, 8, 3]);
  assert.deepEqual([...indexed.palette!], [170, 18, 52, 86, 120, 0, 0, 0, 0]);
  assert.deepEqual([...indexed.alpha!], [255, 255, 0]);
  assert.deepEqual(indexed.pixels, [0, 2, 1, 0, 0, 2]);

  const rgba = decodePng(encodeImageMap(cells, 'rgba-png'));
  assert.equal(rgba.type, 6);
  assert.deepEqual(rgba.pixels, [0, 0, 0, 0, 0, 86, 120, 0, 255, 0, 170, 18, 52, 255, 0, 0, 0, 0]);

  const heights = decodePng(encodeImageMap(cells, 'gray16-png'));
  assert.deepEqual([heights.width, heights.rows, heights.depth, heights.type], [2, 2, 16, 0]);
  assert.deepEqual(heights.pixels, [0, 0, 0, 0, 1, 0, 255, 255, 0, 0]);
  const pgm = Buffer.from(encodeImageMap(cells, 'gray16-pgm'));
  const header = 'P5\n2 2\n65535\n';
  assert.equal(pgm.subarray(0, header.length).toString(), header);
  assert.deepEqual([...pgm.subarray(header.length)], [0, 0, 0, 1, 255, 255, 0, 0]);
});

test('image export rejects formats that would lose data and accepts their exact limits', () => {
  const row = Array.from({ length: 256 }, (_, x) => ({
    x, y: 0, runs: [{ count: 255, color: `#${x.toString(16).padStart(6, '0')}` as Color }],
  }));
  assert.equal(decodePng(encodeImageMap(row, 'indexed-png')).palette?.length, 768);
  assert.deepEqual(decodePng(encodeImageMap(row.slice(0, 1), 'gray8-png')).pixels, [0, 255]);
  const withHole = row.map((cell, index) => index === 255 ? { ...cell, x: 256 } : cell);
  assert.throws(() => encodeImageMap(withHole, 'indexed-png'), /256 visible colors plus a transparent background/);
  assert.equal(decodePng(encodeImageMap(withHole, 'rgba-png')).width, 257);
  const extraColor: Cell = { x: 256, y: 0, runs: [{ count: 1, color: red }] };
  assert.throws(() => encodeImageMap([...row, extraColor], 'indexed-png'), /257 visible colors\./);
  assert.throws(() => encodeImageMap(cells, 'gray8-png'), /65535 voxels.*up to 255/);
  const wide = [cells[0], { ...cells[1], x: 2 ** 30 }];
  assert.throws(() => encodeImageMap(wide, 'gray16-png'), /exceeds Edigraph’s 64 MiB limit/);
});
