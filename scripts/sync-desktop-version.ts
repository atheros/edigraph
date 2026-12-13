import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import pkg from '../package.json' with { type: 'json' };

const manifest = new URL('../src-tauri/Cargo.toml', import.meta.url);
const contents = readFileSync(manifest, 'utf8');
const packageVersion = /(\[package\]\r?\nname = "edigraph"\r?\nversion = ")[^"]+("\r?\n)/;
if (!packageVersion.test(contents)) throw new Error('Could not find the Edigraph package version in Cargo.toml.');

writeFileSync(manifest, contents.replace(packageVersion, (_match, before, after) => `${before}${pkg.version}${after}`));
try {
  execFileSync('cargo', ['update', '--workspace'], { cwd: new URL('../src-tauri/', import.meta.url), stdio: 'inherit' });
} catch (error) {
  writeFileSync(manifest, contents);
  throw error;
}
