// src/session/seededRandom.js
// Seeded replacement for Math.random, installed by the HOST around the engine.
//
// Several protected engine files still call Math.random() directly (shuffles,
// random discard, coin flips, iids). Swapping the global from outside makes a
// whole duel repeatable from one seed without editing any of them.
//
// Only the Godot host installs this. The web build never calls it.

/** mulberry32: small, fast, and identical in every JavaScript engine. Its state() as a seed goes on where it is. */
export function createSeededRandom(seed) {
  let a = seed | 0;
  const next = () => {
    a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  next.state = () => a;
  return next;
}

/** Installs the seeded generator and returns a function that puts the old one back. */
export function installSeededRandom(seed) {
  const previous = Math.random;
  Math.random = createSeededRandom(seed);
  return () => { Math.random = previous; };
}
