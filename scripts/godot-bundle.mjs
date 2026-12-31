// scripts/godot-bundle.mjs
// Builds the JavaScript the Godot game runs, plus the results it must reproduce:
//   godot/generated/engine.bundle.js   rules engine, AI and card data in one file
//   godot/generated/start.json         what the title screen needs before any engine runs: difficulties, relics, card sets, ascension levels, and the cards that opponents play
//   godot/generated/cards.json         every card as it is painted, so that this can be done ahead of time
//   godot/generated/parity.json        final fingerprints of the parity games, from Node
// All are generated and git-ignored. The Godot build runs this when src/ changes.

import { build } from 'esbuild';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import vm from 'node:vm';
import { ARCHETYPES, CARD_DB } from '../src/data/cards.js';
import { DIFFICULTIES } from '../src/data/difficulties.js';
import { RELICS } from '../src/session/campaignPlaces.js';
import { deckFaces } from '../src/session/duelView.js';
import { LEVELS } from '../src/session/ascentLevels.js';
import { DUEL_SETS, SET_CHOICES } from '../src/session/rules.js';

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
  // Production mode keeps DuelCore's debugging actions switched off.
  define: { 'process.env.NODE_ENV': '"production"', 'import.meta.env': '{}' },
  logLevel: 'warning',
});

const difficulties = Object.values(DIFFICULTIES).map(({ id, name, description, startingLife }) => ({ id, name, description, life: startingLife }));
const relics = Object.entries(RELICS).map(([id, { name }]) => ({ id, name }));
writeFileSync(`${out}/start.json`, `${JSON.stringify({ difficulties, relics, cardSets: SET_CHOICES, duelSets: DUEL_SETS, levels: LEVELS.map(([text]) => text), opponents: [...new Set(Object.values(ARCHETYPES).filter(a => !a.set).flatMap(a => a.deck))] }, null, 2)}\n`);
writeFileSync(`${out}/cards.json`, JSON.stringify(deckFaces(CARD_DB.map(c => c.id))));

// Run the bundle itself, not the sources, so Node and Godot execute the same file.
const context = vm.createContext({ console: { log() {}, info() {}, warn() {}, error() {} } });
vm.runInContext(readFileSync(bundle, 'utf8'), context, { filename: bundle });
const parity = JSON.parse(vm.runInContext('Shandalar.recordParity()', context));
writeFileSync(`${out}/parity.json`, `${JSON.stringify(parity, null, 2)}\n`);
console.log(`godot-bundle: engine bundled, ${parity.games.length} parity games recorded`);
