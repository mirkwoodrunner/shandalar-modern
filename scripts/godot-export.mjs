// scripts/godot-export.mjs
// Exports the Godot game:  npm run godot:export -- deck|windows
// The art of Spectral Chaos has to be in godot/ChaosArt (see its SOURCES.md).
// Needs Node, the .NET 10 SDK, Godot 4.7.2 mono and its export templates.
// GODOT must hold the path of the Godot binary (on Windows, the _console.exe).

import { spawn, spawnSync } from 'node:child_process';
import { copyFileSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { writeLicenses } from './godot-licenses.mjs';

const TARGETS = {
  deck: { preset: 'Steam Deck', binary: 'ShandalarModern.x86_64' },
  windows: { preset: 'Windows', binary: 'ShandalarModern.exe' },
};
// The first export for a platform can finish and then never exit (seen in Golem Factory).
const GRACE_MS = 20_000;

const name = process.argv[2];
const target = TARGETS[name];
const godot = process.env.GODOT;
if (!target) fail('Usage: npm run godot:export -- deck|windows');
if (!godot || !existsSync(godot)) fail('Set GODOT to the path of the Godot 4.7.2 mono binary.');

const root = fileURLToPath(new URL('..', import.meta.url));
const art = readdirSync(`${root}godot/ChaosArt`).filter(f => f.endsWith('.jpg'));
if (art.length === 0) fail('There is no card art in godot/ChaosArt. See its SOURCES.md.');
const out = `${root}godot/build/${name}`;
rmSync(out, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
writeFileSync(`${root}godot/build/.gdignore`, '');

// The pack's file list is made early in the export, so the bundle has to exist before it starts.
const bundled = spawnSync(process.execPath, [`${root}scripts/godot-bundle.mjs`], { stdio: 'inherit' });
if (bundled.status !== 0) fail('The engine bundle did not build.');

let log = '';
let timer = null;
const child = spawn(godot, ['--headless', '--path', `${root}godot`, '--export-release', target.preset, `${out}/${target.binary}`]);
const read = chunk => {
  log += chunk;
  if (!timer && /DONE.*savepack/.test(log)) timer = setTimeout(() => child.kill(), GRACE_MS);
};
child.stdout.on('data', read);
child.stderr.on('data', read);
child.on('close', () => {
  clearTimeout(timer);
  const made = [target.binary, 'ShandalarModern.pck'].every(file => existsSync(`${out}/${file}`));
  if (!made || /^ERROR/m.test(log)) { console.error(log); fail(`The ${name} export failed.`); }
  // The music lies beside the pack, or every update would download it again.
  mkdirSync(`${out}/music`);
  for (const file of readdirSync(`${root}godot/Music`).filter(f => f.endsWith('.ogg'))) copyFileSync(`${root}godot/Music/${file}`, `${out}/music/${file}`);
  mkdirSync(`${out}/art`);
  for (const file of art) copyFileSync(`${root}godot/ChaosArt/${file}`, `${out}/art/${file}`);
  try { writeLicenses(out, godot); } catch (error) { fail(`The licenses are missing: ${error.message}`); }
  console.log(`Exported to godot/build/${name}/${target.binary}`);
});

function fail(message) {
  console.error(message);
  process.exit(1);
}
