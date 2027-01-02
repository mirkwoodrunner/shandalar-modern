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
const MOST = 15; // Names in one search.
const HEADERS = { 'User-Agent': 'CardArtLoader/1.0', Accept: 'application/json' };
// Tokens whose picture the owner chose: the print's Scryfall id and its artist.
// Spirit and Saproling: Magic Player Rewards 2001, the oldest art.
const CHOSEN = {
  spirit: ['14ef4815-3dfe-47b3-ad81-1506925280d3', 'John Matson'],
  saproling: ['61587ac5-0cfe-4e5d-baa2-c9a458e40474', 'Jeff Laubenstein'],
  thopter: ['8f4e230e-f604-4803-9cbd-fd08d2863db4', 'Volkan Ba\u01f5a'], // Mirrodin Besieged
};
const wait = () => new Promise(done => { setTimeout(done, 600); });

const known = { ...(!process.argv.includes('--all') && existsSync(file) ? JSON.parse(readFileSync(file, 'utf8')) : {}), ...CHOSEN };
const cards = [...ALL_CARDS, ...TOKEN_DB.map(t => ({ id: t.tokenId, name: t.name }))];
// Scryfall has only what was printed. A card of Spectral Chaos would get the picture of another one with that name.
let missing = cards.filter(c => !known[c.id] && c.set !== 'SPECTRAL_CHAOS');

/** Gives every card of this name the picture, if it has none yet. */
function take(found) {
  if (!found.image_uris?.art_crop) return;
  for (const card of missing.filter(c => !known[c.id] && c.name.toLowerCase() === found.name.toLowerCase())) known[card.id] = [found.id, found.artist];
}

// The first printing there was on paper, so that no card shows the art of a later reissue. The cards of the 1997
// computer game (set past) were never printed then. Extras, or Scryfall leaves out cards it has put a warning on.
const tokens = new Set(TOKEN_DB.map(t => t.tokenId));
const names = [...new Set(missing.filter(c => !tokens.has(c.id)).map(c => c.name))];
for (let at = 0; at < names.length; at += MOST) {
  const query = `(${names.slice(at, at + MOST).map(name => `!"${name}"`).join(' or ')}) (game:paper or set:past)`;
  let page = `https://api.scryfall.com/cards/search?order=released&dir=asc&unique=prints&include_extras=true&q=${encodeURIComponent(query)}`;
  while (page) {
    const answer = await fetch(page, { headers: HEADERS });
    if (answer.status === 404) break;
    if (!answer.ok) throw new Error(`Scryfall answered ${answer.status}.`);
    const found = await answer.json();
    found.data.forEach(take);
    // Later pages only hold later printings.
    const left = names.slice(at, at + MOST).some(name => missing.some(c => c.name === name && !known[c.id]));
    page = found.has_more && left ? found.next_page : null;
    await wait();
  }
  console.log(`${Math.min(at + MOST, names.length)} of ${names.length} names`);
}
missing = missing.filter(c => !known[c.id]);

// Tokens are found by name alone.
for (let at = 0; at < missing.length; at += 75) {
  const identifiers = [...new Set(missing.slice(at, at + 75).map(c => c.name))].map(name => ({ name }));
  const answer = await fetch('https://api.scryfall.com/cards/collection', {
    method: 'POST', body: JSON.stringify({ identifiers }), headers: { ...HEADERS, 'Content-Type': 'application/json' },
  });
  if (!answer.ok) throw new Error(`Scryfall answered ${answer.status}.`);
  (await answer.json()).data.forEach(take);
  await wait();
}
missing = missing.filter(c => !known[c.id]);

for (const card of [...missing, ...cards.filter(c => c.set === 'SPECTRAL_CHAOS')]) known[card.id] = null;
const lines = Object.keys(known).filter(id => cards.some(c => c.id === id)).sort().map(id => `${JSON.stringify(id)}: ${JSON.stringify(known[id])}`);
writeFileSync(file, `{\n${lines.join(',\n')}\n}\n`);
if (missing.length) console.log(`Without a picture: ${missing.map(c => c.name).join(', ')}`);
