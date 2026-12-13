import { readFileSync } from 'node:fs';
import pkg from '../package.json' with { type: 'json' };
import lock from '../package-lock.json' with { type: 'json' };
import releaseManifest from '../.release-please-manifest.json' with { type: 'json' };

const [, , mode] = process.argv;
const { version } = pkg;
const tag = `v${version}`;

if (!/^v\d+\.\d+\.\d+(?:-[0-9A-Za-z.-]+)?(?:\+[0-9A-Za-z.-]+)?$/.test(tag)) {
  throw new Error(`Invalid release version ${JSON.stringify(version)}.`);
}
if (mode && mode !== '--notes' && mode !== tag) {
  throw new Error(`Release tag ${mode} must match ${tag} in package.json.`);
}

const cargo = readFileSync(new URL('../src-tauri/Cargo.toml', import.meta.url), 'utf8');
const cargoLock = readFileSync(new URL('../src-tauri/Cargo.lock', import.meta.url), 'utf8');
const versions = {
  'package-lock.json': lock.version,
  'package-lock.json root package': lock.packages[''].version,
  '.release-please-manifest.json': releaseManifest['.'],
  'src-tauri/Cargo.toml': cargo.match(/^\[package\]\r?\nname = "edigraph"\r?\nversion = "([^"]+)"/m)?.[1],
  'src-tauri/Cargo.lock': cargoLock.match(/^\[\[package\]\]\r?\nname = "edigraph"\r?\nversion = "([^"]+)"/m)?.[1],
};
for (const [file, actual] of Object.entries(versions)) {
  if (actual !== version) throw new Error(`${file} must record Edigraph ${version}. Found ${actual ?? 'no version'}.`);
}

const changelog = readFileSync(new URL('../CHANGELOG.md', import.meta.url), 'utf8').replaceAll('\r\n', '\n');
const section = changelog.split(/^##[ \t]+/m).slice(1).find(entry => {
  const heading = entry.split('\n', 1)[0].trim();
  return heading === version || heading.startsWith(`${version} `) || heading.startsWith(`[${version}]`);
});
const notes = section?.split('\n').slice(1).join('\n').trim();
if (!notes) throw new Error(`CHANGELOG.md needs a release entry for ${version}.`);

if (mode === '--notes') console.log(notes);
else console.log(tag);
