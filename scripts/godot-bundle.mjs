// scripts/godot-bundle.mjs
// Builds the JavaScript the Godot game runs, plus the results it must reproduce:
//   godot/generated/engine.bundle.js   rules engine, AI and card data in one file
//   godot/generated/parity.json        final fingerprints of the parity games, from Node
// Both are generated and git-ignored. The Godot build runs this when src/ changes.

import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';

const root = fileURLToPath(new URL('..', import.meta.url));
const out = `${root}godot/generated`;
const bundle = `${out}/engine.bundle.js`;

mkdirSync(out, { recursive: true });
await build({
  entryPoints: [`${root}src/session/hostEntry.js`],
  outfile: bundle,
  bundle: true,
  format: 'iife',
  target: 'es2022',
  charset: 'utf8',
  // Production mode keeps DuelCore's sandbox-only actions switched off.
  define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
  logLevel: 'warning',
});

// Run the bundle itself, not the sources, so Node and Godot execute the same file.
const context = vm.createContext({ console: { log() {}, info() {}, warn() {}, error() {} } });
vm.runInContext(readFileSync(bundle, 'utf8'), context, { filename: bundle });
const parity = JSON.parse(vm.runInContext('Shandalar.recordParity()', context));
writeFileSync(`${out}/parity.json`, `${JSON.stringify(parity, null, 2)}\n`);
console.log(`godot-bundle: engine bundled, ${parity.games.length} parity games recorded`);
