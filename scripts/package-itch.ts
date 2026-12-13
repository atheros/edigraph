import { mkdir, readdir, readFile, writeFile } from 'node:fs/promises';
import { join, relative, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { zipSync } from 'fflate';
import pkg from '../package.json' with { type: 'json' };

const dist = fileURLToPath(new URL('../dist-web/', import.meta.url));
const output = fileURLToPath(new URL('../dist-itch/', import.meta.url));
const entries = await readdir(dist, { recursive: true, withFileTypes: true });
const files = Object.fromEntries(await Promise.all(entries.filter(entry => entry.isFile()).map(async entry => {
  const path = join(entry.parentPath, entry.name);
  const name = relative(dist, path).split(sep).join('/');
  return [name, await readFile(path)] as const;
})));

if (!files['index.html']) throw new Error('The web build must contain index.html at its root.');
files.LICENSE = await readFile(new URL('../LICENSE', import.meta.url));

await mkdir(output, { recursive: true });
const archive = `edigraph-${pkg.version}-itch.zip`;
await writeFile(join(output, archive), zipSync(files, { level: 6 }));
console.log(`Created dist-itch/${archive}`);
