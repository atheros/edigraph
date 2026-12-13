import { diagnostic, diagnosticMessages, DiagnosticError, formatTemplate, type Diagnostic } from '../core/diagnostics.ts';
import { zlibSync } from 'fflate';
import { height, type Cell, type Color } from '../core/model.ts';

export const COLOR_MAP_FORMATS = ['indexed-png', 'rgba-png'] as const;
export const HEIGHT_MAP_FORMATS = ['gray16-png', 'gray8-png', 'gray16-pgm'] as const;
export type ImageMap = 'color-map' | 'height-map';
export type ImageFormat = typeof COLOR_MAP_FORMATS[number] | typeof HEIGHT_MAP_FORMATS[number];
export const JPEG_MAP_FORMATS = ['color-jpeg', 'height-jpeg'] as const;
type MapJpegFormat = typeof JPEG_MAP_FORMATS[number];
export type DesktopImageFormat = ImageFormat | MapJpegFormat;

export const IMAGE_FORMATS = {
  'indexed-png': { map: 'color-map', label: 'PNG · Indexed', extension: 'png', mime: 'image/png', bytesPerPixel: 1 },
  'rgba-png': { map: 'color-map', label: 'PNG · RGBA', extension: 'png', mime: 'image/png', bytesPerPixel: 4 },
  'gray16-png': { map: 'height-map', label: 'PNG · 16-bit grayscale', extension: 'png', mime: 'image/png', bytesPerPixel: 2 },
  'gray8-png': { map: 'height-map', label: 'PNG · 8-bit grayscale', extension: 'png', mime: 'image/png', bytesPerPixel: 1 },
  'gray16-pgm': { map: 'height-map', label: 'PGM · 16-bit grayscale', extension: 'pgm', mime: 'image/x-portable-graymap', bytesPerPixel: 2 },
  'color-jpeg': { map: 'color-map', label: 'JPEG', extension: 'jpg', mime: 'image/jpeg', bytesPerPixel: 4 },
  'height-jpeg': { map: 'height-map', label: 'JPEG · Grayscale', extension: 'jpg', mime: 'image/jpeg', bytesPerPixel: 4 },
} as const satisfies Record<DesktopImageFormat, { map: ImageMap; label: string; extension: string; mime: string; bytesPerPixel: number }>;

const MAX_RASTER_BYTES = 64 * 1024 * 1024;
const MAX_PALETTE_ENTRIES = 256;

export function inspectImageMap(cells: readonly Cell[]) {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  let maxHeight = 0;
  const colors = new Set<Color>();
  for (const { x, y, runs } of cells) {
    minX = Math.min(minX, x);
    minY = Math.min(minY, y);
    maxX = Math.max(maxX, x);
    maxY = Math.max(maxY, y);
    maxHeight = Math.max(maxHeight, height(runs));
    colors.add(runs[runs.length - 1].color);
  }
  const width = cells.length ? maxX - minX + 1 : 0;
  const rows = cells.length ? maxY - minY + 1 : 0;
  const background = width * rows > cells.length;
  return { minX, maxY, width, rows, maxHeight, colors, background };
}

export type ImageMapInfo = ReturnType<typeof inspectImageMap>;

export function imageExportIssue(info: ImageMapInfo, format: DesktopImageFormat): Diagnostic | undefined {
  if (!info.width) return diagnostic('diagnostic.imageEmpty');
  if (format === 'indexed-png' && info.colors.size + Number(info.background) > MAX_PALETTE_ENTRIES) {
    const key = info.background ? 'diagnostic.imageIndexedBackgroundLimit' : 'diagnostic.imageIndexedLimit';
    return diagnostic(key, { count: info.colors.size });
  }
  if (format === 'gray8-png' && info.maxHeight > 255) {
    return diagnostic('diagnostic.imageGray8Limit', { height: info.maxHeight });
  }
  if ((format === 'gray16-png' || format === 'gray16-pgm') && info.maxHeight > 65535) {
    return diagnostic('diagnostic.imageGray16Limit', { height: info.maxHeight });
  }
  if (rowStride(info.width, format) * info.rows > MAX_RASTER_BYTES) {
    return diagnostic('diagnostic.imageRasterLimit', { width: info.width, height: info.rows });
  }
  if (IMAGE_FORMATS[format].extension === 'jpg' && Math.max(info.width, info.rows) > 16384) {
    return diagnostic('diagnostic.imageJpegLimit');
  }
}

export function imageExportProblem(info: ImageMapInfo, format: DesktopImageFormat): string | undefined {
  const issue = imageExportIssue(info, format);
  if (issue) return formatTemplate(diagnosticMessages[issue.key], issue.values, String);
}

function rowStride(width: number, format: DesktopImageFormat) {
  const filterByte = IMAGE_FORMATS[format].extension === 'png' ? 1 : 0;
  return width * IMAGE_FORMATS[format].bytesPerPixel + filterByte;
}

function join(parts: readonly Uint8Array[]) {
  const result = new Uint8Array(parts.reduce((size, part) => size + part.length, 0));
  let offset = 0;
  for (const part of parts) {
    result.set(part, offset);
    offset += part.length;
  }
  return result;
}

const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ ((value & 1) * 0xedb88320);
  return value;
});

function pngChunk(type: string, data = new Uint8Array()) {
  const chunk = new Uint8Array(data.length + 12);
  const view = new DataView(chunk.buffer);
  view.setUint32(0, data.length);
  for (let i = 0; i < 4; i++) chunk[4 + i] = type.charCodeAt(i);
  chunk.set(data, 8);
  let crc = 0xffffffff;
  for (let i = 4; i < chunk.length - 4; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ chunk[i]) & 255];
  view.setUint32(chunk.length - 4, crc ^ 0xffffffff);
  return chunk;
}

function png(info: ImageMapInfo, pixels: Uint8Array, bitDepth: number, colorType: number, palette: Uint8Array[]) {
  const header = new Uint8Array(13);
  const view = new DataView(header.buffer);
  view.setUint32(0, info.width);
  view.setUint32(4, info.rows);
  header[8] = bitDepth;
  header[9] = colorType;
  return join([
    Uint8Array.of(137, 80, 78, 71, 13, 10, 26, 10),
    pngChunk('IHDR', header), ...palette,
    pngChunk('IDAT', zlibSync(pixels)), pngChunk('IEND'),
  ]);
}

function orderedColors(visible: ReadonlySet<Color>, palette: readonly Color[]) {
  const colors = new Set(palette.filter(color => visible.has(color)));
  visible.forEach(color => colors.add(color));
  return [...colors];
}

function rgb(color: Color) {
  const value = Number.parseInt(color.slice(1), 16);
  return [(value >>> 16) & 255, (value >>> 8) & 255, value & 255];
}

function mapRaster(cells: readonly Cell[], format: DesktopImageFormat, palette: readonly Color[] = []) {
  const info = inspectImageMap(cells);
  const problem = imageExportProblem(info, format);
  if (problem) throw new Error(problem);

  const { extension, bytesPerPixel, map } = IMAGE_FORMATS[format];
  const stride = rowStride(info.width, format);
  const pixels = new Uint8Array(stride * info.rows);
  const view = new DataView(pixels.buffer);
  const sampleOffset = extension === 'png' ? 1 : 0;
  if (format === 'color-jpeg') pixels.fill(255);
  if (format === 'height-jpeg') {
    for (let offset = 3; offset < pixels.length; offset += 4) pixels[offset] = 255;
  }
  const indexed = format === 'indexed-png';
  const colors = indexed ? orderedColors(info.colors, palette) : [];
  const indices = new Map(colors.map((color, index) => [color, index]));
  const paletteChunks: Uint8Array[] = [];
  if (indexed) {
    const table = colors.flatMap(rgb);
    if (info.background) {
      table.push(0, 0, 0);
      for (let row = 0; row < info.rows; row++) {
        pixels.fill(colors.length, row * stride + 1, (row + 1) * stride);
      }
    }
    paletteChunks.push(pngChunk('PLTE', Uint8Array.from(table)));
    if (info.background) {
      const alpha = new Uint8Array(colors.length + 1);
      alpha.fill(255, 0, colors.length);
      paletteChunks.push(pngChunk('tRNS', alpha));
    }
  }
  for (const { x, y, runs } of cells) {
    // The top view has +X to the right and +Y toward the top of the image.
    const offset = (info.maxY - y) * stride + sampleOffset + (x - info.minX) * bytesPerPixel;
    if (map === 'height-map') {
      const count = height(runs);
      if (format === 'height-jpeg') pixels.fill(Math.round(count / info.maxHeight * 255), offset, offset + 3);
      else if (bytesPerPixel === 1) pixels[offset] = count;
      else view.setUint16(offset, count);
    } else {
      const color = runs[runs.length - 1].color;
      if (indexed) pixels[offset] = indices.get(color)!;
      else {
        pixels.set(rgb(color), offset);
        pixels[offset + 3] = 255;
      }
    }
  }
  return { info, pixels, paletteChunks };
}

export function encodeImageMap(cells: readonly Cell[], format: ImageFormat, palette: readonly Color[] = []) {
  const { info, pixels, paletteChunks } = mapRaster(cells, format, palette);
  const { extension, bytesPerPixel, map } = IMAGE_FORMATS[format];
  if (extension === 'pgm') {
    const header = new TextEncoder().encode(`P5\n${info.width} ${info.rows}\n65535\n`);
    return join([header, pixels]);
  }
  let colorType = 0;
  if (format === 'indexed-png') colorType = 3;
  if (format === 'rgba-png') colorType = 6;
  return png(info, pixels, map === 'height-map' ? bytesPerPixel * 8 : 8, colorType, paletteChunks);
}

export async function encodeJpegMap(cells: readonly Cell[], format: MapJpegFormat) {
  const { width, height, data } = jpegMapRaster(cells, format);
  const canvas = new OffscreenCanvas(width, height);
  const context = canvas.getContext('2d');
  if (!context) throw new DiagnosticError('diagnostic.imageCreateJpeg');
  context.putImageData(new ImageData(new Uint8ClampedArray(data.buffer), width, height), 0, 0);
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.95 });
  if (blob.type !== 'image/jpeg') throw new DiagnosticError('diagnostic.imageEncodeJpeg');
  return new Uint8Array(await blob.arrayBuffer());
}

export function jpegMapRaster(cells: readonly Cell[], format: MapJpegFormat) {
  const { info, pixels } = mapRaster(cells, format);
  return { width: info.width, height: info.rows, data: pixels };
}
