#!/usr/bin/env node
import { readFile } from 'node:fs/promises';
import { extname, resolve } from 'node:path';
import { parseArgs } from 'node:util';
import { COLOR_DEPTH_LAYERS } from './core/color-depth.ts';
import { readProject } from './core/model.ts';
import { DEFAULT_THREE_MF_PROFILE, listExportFeatures, THREE_MF_PROFILES, type ExportOptions } from './exporters/export.ts';
import { exportProject } from './exporters/project-export.ts';
import { STL_UNITS } from './exporters/stl.ts';
import { saveNewFile } from './node-files.ts';

const exportUsage = 'edigraph-cli export <project> <output> [options]';
const listUsage = 'edigraph-cli list-features <project>';
const help = { type: 'boolean', short: 'h' } as const;

function parseChoice<T extends string | number>(option: string, value: string | undefined, choices: readonly T[]) {
  if (value === undefined) return undefined;
  const choice = choices.find(candidate => String(candidate) === value);
  if (choice === undefined) throw new Error(`${option} must be one of ${choices.join(', ')}.`);
  return choice;
}

async function exportModel(args: string[]) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: {
    help,
    profile: { type: 'string' },
    units: { type: 'string' },
    'color-depth-layers': { type: 'string' },
    'no-base': { type: 'boolean' },
    'no-voxels': { type: 'boolean' },
    magnet: { type: 'string', multiple: true },
    loop: { type: 'string', multiple: true },
    'no-magnets': { type: 'boolean' },
    'no-loops': { type: 'boolean' },
  } });
  if (values.help) {
    console.log(`Usage: ${exportUsage}

Export to binary STL or 3MF according to the output file extension.
All available print features are included by default. Output files must be new.

Options:
  --profile <name>         3MF profile (${THREE_MF_PROFILES.join(', ')}). Default: ${DEFAULT_THREE_MF_PROFILE}.
  --units <unit>           STL units (${STL_UNITS.join(', ')}). Default: mm.
  --color-depth-layers <n>  Thin color depth (${COLOR_DEPTH_LAYERS.join(', ')}). Requires a multi-part or multi-extruder 3MF and voxels.
  --no-base               Omit the base and its magnet holes and keychain loops.
  --no-voxels             Omit the voxel relief.
  --magnet <id>           Include only the specified magnet holes. Repeat for more IDs.
  --loop <id>             Include only the specified keychain loops. Repeat for more IDs.
  --no-magnets            Omit all magnet holes.
  --no-loops              Omit all keychain loops.
  -h, --help              Show this help.`);
    return;
  }
  const [projectPath, outputPath] = positionals;
  if (positionals.length !== 2 || !projectPath || !outputPath) throw new Error(`Usage: ${exportUsage}`);

  if (values['no-magnets'] && values.magnet) throw new Error('Choose either --magnet or --no-magnets.');
  if (values['no-loops'] && values.loop) throw new Error('Choose either --loop or --no-loops.');
  const features = {
    base: values['no-base'] ? false : undefined,
    voxels: values['no-voxels'] ? false : undefined,
    magnetIds: values['no-magnets'] ? [] : values.magnet,
    loopIds: values['no-loops'] ? [] : values.loop,
  };

  const extension = extname(outputPath).toLowerCase();
  let options: ExportOptions;
  if (extension === '.stl') {
    if (values.profile !== undefined || values['color-depth-layers'] !== undefined) {
      throw new Error('--profile and --color-depth-layers require 3MF output.');
    }
    options = { format: 'stl', units: parseChoice('--units', values.units, STL_UNITS), features };
  } else if (extension === '.3mf') {
    if (values.units !== undefined) throw new Error('--units requires STL output.');
    options = {
      format: '3mf', features,
      profile: parseChoice('--profile', values.profile, THREE_MF_PROFILES),
      colorDepthLayers: parseChoice('--color-depth-layers', values['color-depth-layers'], COLOR_DEPTH_LAYERS),
    };
  } else throw new Error('Use an output path ending in .stl or .3mf.');

  const project = readProject(await readFile(projectPath, 'utf8'));
  const { bytes } = await exportProject(project, options);
  const path = resolve(outputPath);
  await saveNewFile(path, bytes);
  console.log(`Exported ${path}`);
}

async function listFeatures(args: string[]) {
  const { positionals, values } = parseArgs({ args, allowPositionals: true, options: { help } });
  if (values.help) {
    console.log(`Usage: ${listUsage}\n\nList available export features and their IDs as JSON.`);
    return;
  }
  const [projectPath] = positionals;
  if (positionals.length !== 1 || !projectPath) throw new Error(`Usage: ${listUsage}`);
  const { cells, profile, features } = readProject(await readFile(projectPath, 'utf8'));
  console.log(JSON.stringify(listExportFeatures(Boolean(cells.length), profile, features ?? []), null, 2));
}

try {
  const [command, ...args] = process.argv.slice(2);
  switch (command) {
    case 'export': await exportModel(args); break;
    case 'list-features': await listFeatures(args); break;
    case undefined:
    case '--help':
    case '-h':
      console.log(`Usage:\n  ${exportUsage}\n  ${listUsage}\n\nRun either command with --help for details.`);
      break;
    default: throw new Error(`Unknown command ${JSON.stringify(command)}. Run edigraph-cli --help.`);
  }
} catch (error) {
  console.error(`edigraph-cli: ${error instanceof Error ? error.message : String(error)}`);
  process.exitCode = 1;
}
