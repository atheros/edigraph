import { alpineProject } from './alpine-example.ts';
import { DEFAULT_PALETTE, DEFAULT_PROFILE, exampleProject, type Cell, type Color, type Project } from './model.ts';

export function blankProject(): Project {
  return { version: 1, name: 'Untitled', cells: [], profile: { ...DEFAULT_PROFILE }, palette: [...DEFAULT_PALETTE] };
}

type Paint = { color: Color; height: number; name: string };

function pixelProject(name: string, rows: string[], paints: Record<string, Paint>): Project {
  const cells: Cell[] = [];
  rows.forEach((row, y) => [...row].forEach((pixel, x) => {
    const paint = paints[pixel];
    if (paint) cells.push({ x: x - Math.floor(row.length / 2), y: Math.floor(rows.length / 2) - y,
      runs: [{ color: paint.color, count: paint.height }] });
  }));
  const palette = Object.values(paints);
  return {
    ...blankProject(), name, cells, palette: palette.map(paint => paint.color),
    paletteNames: Object.fromEntries(palette.map(paint => [paint.color, paint.name])),
  };
}

type ExampleId = 'christmasTree' | 'alpineSunset' | 'forestMushroom' | 'pocketRocket' | 'pixelHeart';

export function exampleProjects(): { id: ExampleId; project: Project; description: string }[] {
  return [
    { id: 'christmasTree', project: { ...exampleProject(), name: 'Christmas tree' }, description: 'Raised ornaments' },
    { id: 'alpineSunset', project: alpineProject(), description: 'Mountain and lake badge' },
    { id: 'forestMushroom', project: pixelProject('Forest mushroom', [
      '.....rrrrr.....',
      '...rrrrrrrrr...',
      '..rrwwrrrrrrr..',
      '.rrrwwrrrwwrrr.',
      '.rrrrrrrrwwrrr.',
      'rrwrrrrrrrrrrrr',
      'rrwrrrrwrrrrrrr',
      'rrrrrrwwwrrrrrr',
      '.ddddddddddddd.',
      '...ddddddddd...',
      '.....csssc.....',
      '.....csssc.....',
      '.....csssc.....',
      '....ccssscc....',
      '....ccccccc....',
    ], {
      r: { color: '#cf4546', height: 4, name: 'Scarlet' },
      w: { color: '#fff2d6', height: 5, name: 'Ivory' },
      d: { color: '#883e51', height: 2, name: 'Mulberry' },
      c: { color: '#d8a580', height: 2, name: 'Sand' },
      s: { color: '#f4d7ab', height: 3, name: 'Cream' },
    }), description: 'Spotted cap and stem' },
    { id: 'pocketRocket', project: pixelProject('Pocket rocket', [
      '......r......',
      '.....rrr.....',
      '....rrrrr....',
      '....wwwws....',
      '...wwwwwss...',
      '...wwbbbss...',
      '...wblbbss...',
      '...wbbbbss...',
      '...wwwwwss...',
      '..rwwwwwssr..',
      '.rrwwwwwssrr.',
      'rrrwwwwwssrrr',
      'rrrdddddddrrr',
      '....fffff....',
      '....fyyff....',
      '.....yyf.....',
      '......y......',
    ], {
      r: { color: '#ea4869', height: 2, name: 'Coral' },
      w: { color: '#f4eddd', height: 4, name: 'Ivory' },
      s: { color: '#a5b7d3', height: 3, name: 'Steel' },
      b: { color: '#3e74a8', height: 5, name: 'Ocean' },
      l: { color: '#8ae3de', height: 6, name: 'Aqua' },
      d: { color: '#484260', height: 3, name: 'Charcoal' },
      f: { color: '#fa8b4b', height: 2, name: 'Orange' },
      y: { color: '#ffd653', height: 3, name: 'Gold' },
    }), description: 'Raised porthole' },
    { id: 'pixelHeart', project: pixelProject('Pixel heart', [
      '..ppp...ppp..',
      '.ppppp.ppppp.',
      'ppwpppppppppp',
      'pwwppppppppdp',
      'pppppppppppdp',
      '.pppppppppdd.',
      '..pppppppdd..',
      '...pppppdd...',
      '....pppdd....',
      '.....pdd.....',
      '......d......',
    ], {
      p: { color: '#ea527e', height: 3, name: 'Berry' },
      w: { color: '#ffacbf', height: 4, name: 'Blush' },
      d: { color: '#b33865', height: 2, name: 'Plum' },
    }), description: 'Three-color relief' },
  ];
}
