import { DEFAULT_PROFILE, type Cell, type Color, type Project } from '../../src/core/model.ts';

const palette = {
  Apricot: '#e98265',
  Glacier: '#75c6bc',
  Ink: '#292543',
  Parchment: '#edd5a1',
  Sunlight: '#ffc967',
  Lilac: '#9b689a',
  Slate: '#535980',
  Lake: '#36788b',
  Pine: '#234b60',
  Snow: '#fff2de',
} as const satisfies Record<string, Color>;

function inBadge(x: number, y: number) {
  const horizontal = Math.max(0, Math.abs(x) - 14);
  const vertical = Math.max(0, Math.abs(y) - 9);
  return horizontal ** 2 + vertical ** 2 <= 16;
}

export function alpineProject(): Project {
  const cells: Cell[] = [];
  const { Apricot, Glacier, Ink, Parchment, Sunlight, Lilac, Slate, Lake, Pine, Snow } = palette;
  for (let y = -13; y <= 13; y++) {
    for (let x = -18; x <= 18; x++) {
      if (!inBadge(x, y)) continue;
      const frame = [[1, 0], [-1, 0], [0, 1], [0, -1]].some(([dx, dy]) => !inBadge(x + dx, y + dy));
      let color: Color = Apricot;
      let top = 2;
      if (y >= 9) color = Lilac;
      if (y >= 1 && y <= 3) color = Sunlight;
      if ((x - 8) ** 2 + (y - 7) ** 2 <= 15) {
        color = Sunlight;
        top = 4;
        if (y >= 7) color = Snow;
      }
      const rightRidge = 5 - Math.ceil(Math.abs(x - 11) * 0.62);
      if (y <= rightRidge && y >= -4) {
        color = Lilac;
        top = 4;
      }
      const farPeak = 6 - Math.ceil(Math.abs(x + 13) * 0.83);
      if (y <= farPeak && y >= -4) {
        color = Slate;
        top = 5;
      }
      const crest = x <= -4 ? 10 - Math.ceil((-4 - x) * 0.92) : 10 - Math.ceil((x + 4) * 0.58);
      if (y <= crest && y >= -4) {
        color = x <= -4 - Math.floor((crest - y) * 0.48) ? Pine : Slate;
        top = 8;
        if (y >= 5 + Math.floor(Math.abs(x + 4) % 4 / 2)) {
          color = y >= 7 || x < -5 ? Snow : Glacier;
          top = 10;
        }
      }
      if (y <= -5) {
        color = y <= -10 ? Pine : Lake;
        top = 3;
        if ((y === -6 && x >= 2 && x <= 12) || (y === -9 && x >= -2 && x <= 7) ||
            (y === -11 && x >= 2 && x <= 13) || (y === -8 && x >= -10 && x <= -7)) {
          color = Glacier;
          top = 4;
        }
        if (y === -7 && x >= 5 && x <= 9) {
          color = Sunlight;
          top = 4;
        }
      }
      for (const [treeX, treeY, branches] of [
        [-13, -11, [0, 3, 2, 1, 2, 1, 0]],
        [-7, -11, [0, 2, 1, 1, 0]],
        [13, -11, [0, 3, 2, 1, 2, 1, 0, 0]],
      ] as const) {
        const row = y - treeY;
        const spread = branches[row];
        if (spread !== undefined && Math.abs(x - treeX) <= spread) {
          color = row === 0 || x > treeX + 1 ? Ink : Pine;
          top = 7 + Math.floor(row / 3);
        }
      }
      if (frame) {
        color = Parchment;
        top = 5;
      }
      cells.push({ x, y, runs: [{ color: Ink, count: 2 }, { color, count: top }] });
    }
  }
  return {
    version: 1,
    name: 'Alpine sunset',
    profile: { ...DEFAULT_PROFILE, name: 'Relief badge', pitch: 2.2, layer: 0.45, baseColor: Ink, baseThickness: 3.2, baseOffset: 1.55 },
    palette: Object.values(palette),
    paletteNames: Object.fromEntries(Object.entries(palette).map(([name, color]) => [color, name])),
    cells,
  };
}
