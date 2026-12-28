// scripts/godot-art.mjs
// Looks up which Scryfall picture belongs to each card, so that the Godot game can fetch a picture directly
// instead of searching for it first. Writes godot/Art/art.json: { card id: [Scryfall id, artist] }, or null for a card
// that has no picture there. No pictures are stored.
// Run it after adding cards: npm run godot:art. It keeps what is there, and asks only for what is new, or for
// everything with --all.

import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { ALL_CARDS } from '../src/data/cards.js';
import { TOKEN_DB } from '../src/data/tokens.js';

const file = fileURLToPath(new URL('../godot/Art/art.json', import.meta.url));
// The oldest classic printing, or whichever one Scryfall shows first, as src/utils/scryfallArt.js has it.
const SETS = ['lea', 'leb', '2ed', '3ed', '4ed', undefined];
const MOST = 75; // For each request.

const known = !process.argv.includes('--all') && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {};
const cards = [...ALL_CARDS, ...TOKEN_DB.map(t => ({ id: t.tokenId, name: t.name }))];
// Scryfall has only what was printed. A card of a set of its own would get the picture of another one with that name.
let missing = cards.filter(c => !known[c.id] && !c.set);

for (const set of SETS) {
  const names = [...new Set(missing.map(c => c.name))];
  for (let at = 0; at < names.length; at += MOST) {
    const identifiers = names.slice(at, at + MOST).map(name => ({ name, ...(set && { set }) }));
    const answer = await fetch('https://api.scryfall.com/cards/collection', {
      method: 'POST', body: JSON.stringify({ identifiers }),
      headers: { 'User-Agent': 'CardArtLoader/1.0', Accept: 'application/json', 'Content-Type': 'application/json' },
    });
    if (!answer.ok) throw new Error(`Scryfall answered ${answer.status}.`);
    for (const found of (await answer.json()).data) {
      if (!found.image_uris?.art_crop) continue;
      for (const card of missing.filter(c => c.name.toLowerCase() === found.name.toLowerCase())) known[card.id] = [found.id, found.artist];
    }
    await new Promise(done => { setTimeout(done, 600); });
  }
  missing = missing.filter(c => !known[c.id]);
  console.log(`${set ?? 'any set'}: ${missing.length} of ${cards.length} cards left`);
}

for (const card of [...missing, ...cards.filter(c => c.set)]) known[card.id] = null;
const lines = Object.keys(known).filter(id => cards.some(c => c.id === id)).sort().map(id => `${JSON.stringify(id)}: ${JSON.stringify(known[id])}`);
writeFileSync(file, `{\n${lines.join(',\n')}\n}\n`);
if (missing.length) console.log(`Without a picture: ${missing.map(c => c.name).join(', ')}`);
