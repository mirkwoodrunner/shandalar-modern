// src/data/cardScripts.js
// What a card script may say (docs/SYSTEMS.md S36). The engine runs it (engine/core/scripts.js);
// everything else only reads it.

/** What a spell or ability with a script may be aimed at: its `aim`. */
export const AIMS = ['ownPermanent', 'redSpell', 'nontoken', 'flyingAttacker', 'nonartifactNonblack', 'bigCreature', 'smallCreature', 'cheapBuriedCreature', 'wall', 'inCombat', 'groundedAttacker', 'greenCreature', 'whiteCreature', 'artifactOrEnchantment', 'landOrNonblack', 'creatureAura', 'ownBuriedEnchantment', 'foesNonblack', 'any', 'player', 'opponent', 'permanent', 'creature', 'land', 'artifact', 'enchantment', 'flyer', 'legend',
  'grounded', 'nonblack', 'tappedCreature', 'blocker', 'blockedCreature', 'thing', 'ownThing', 'attacker', 'itsBlocker', 'hurtCreature', 'nonbasicLand',
  'shadowed', 'shadowAttacker', 'firstStriker', 'trampler', 'ownCreature', 'foesEnchantment', 'ownAttacker', 'reflection', 'quickSpell', 'anySpell',
  'artifactOrCreature', 'nontokenCreature', 'artifactCreature', 'noncreatureArtifact', 'otherBuriedArtifact', 'allured', 'playerSpell', 'atSelf', 'bountied', 'accompanied', 'fighter', 'foesCreature',
  'buriedCreature', 'ownBuriedCard', 'ownBuriedCreature', 'ownBuriedArtifact', 'ownBuriedLand', 'ownBuriedInstant', 'ownBuriedSorcery'];

/** Each op, with the fields it needs and the ones it may have. */
export const OPS = {
  untapLands: { needs: ['amount'] },
  brand: { needs: [] },
  decay: { needs: ['amount'] },
  repopulate: { needs: [] },
  impulse: { needs: ['amount'] },
  payOrLose: { needs: ['mana', 'amount'] },
  wake: { needs: ['power', 'toughness', 'subtype'], may: ['keywords', 'protectionFromSpell'] },
  sleep: { needs: [] },
  keepOrSacrifice: { needs: ['mana', 'to'] },
  upTo: { needs: ['amount', 'kind', 'does', 'steps'] },
  counterTarget: { needs: [] },
  rally: { needs: ['power', 'toughness'] },
  damage: { needs: ['to', 'amount'], may: ['from', 'holding'] },
  draw: { needs: ['amount'], may: ['who'] },
  gainLife: { needs: ['amount'], may: ['who'] },
  loseLife: { needs: ['amount'], may: ['who'] },
  destroy: { needs: ['to'], may: ['buried'] },
  bounce: { needs: ['to'] },
  toLibraryTop: { needs: ['to'], may: ['buried'] },
  reanimate: { needs: ['to'], may: ['while'] },
  regrow: { needs: ['to'] },
  mill: { needs: ['amount'], may: ['who'] },
  regenerate: { needs: ['to'], may: ['grows'] },
  oath: { needs: ['measure'] },
  scroll: { needs: ['amount'] },
  sage: { needs: [] },
  hoard: { needs: [] },
  swapHoard: { needs: [] },
  spill: { needs: [] },
  meddle: { needs: ['amount'] },
  boobyName: { needs: [] },
  licid: { needs: ['end'], may: ['mod', 'abilities', 'triggers', 'control'] },
  unlicid: { needs: [] },
  sacrifice: { needs: ['amount'], may: ['who'] },
  searchLand: { needs: ['amount'], may: ['tapped', 'may', 'land', 'to', 'any', 'type', 'creature', 'atMost'] },
  bounceLater: { needs: [], may: ['to'] },
  cantBlock: { needs: ['to'] },
  cantAttack: { needs: ['to'] },
  mustAttack: { needs: ['to'] },
  animate: { needs: ['to', 'power', 'toughness'], may: ['artifact', 'subtype', 'keywords'] },
  dance: { needs: [] },
  loot: { needs: ['amount'], may: ['discard'] },
  pump: { needs: ['to'], may: ['power', 'toughness'] },
  grantKeyword: { needs: ['to', 'keyword'] },
  addCounters: { needs: ['to', 'counter', 'amount'] },
  addMana: { needs: ['mana'], may: ['who'] },
  createToken: { needs: ['token', 'amount'], may: ['doomed', 'fleeting', 'who'] },
  discard: { needs: ['amount'], may: ['who', 'picks', 'only', 'upTo'] },
  extraTurn: { needs: [], may: ['who'] },
  prevent: { needs: ['to', 'amount'], may: ['grows'] },
  tap: { needs: ['to'] },
  tapOrUntap: { needs: ['to'] },
  hold: { needs: ['to'], may: ['whileThere'] },
  gainControl: { needs: ['to'], may: ['while'] },
  loseKeyword: { needs: ['to', 'keyword'] },
  outOfTheFight: { needs: ['to'] },
  strikeInstead: { needs: ['to'] },
  passDamage: { needs: ['to'] },
  stopFighting: { needs: ['to'] },
  withdraw: { needs: ['to'] },
  strikeItself: { needs: ['to'] },
  protect: { needs: ['to'] },
  blockMore: { needs: ['to'] },
  keepOnly: { needs: ['kinds'], may: ['among'] },
  digFor: { needs: ['find'], may: ['to', 'rest'] },
  fetchSame: { needs: [], may: ['to', 'of'] },
  returnLost: { needs: [] },
  giveOrders: { needs: ['to'] },
  guard: { needs: [], may: ['to', 'colors'] },
  chant: { needs: ['to'] },
  mute: { needs: ['to'] },
  preventCombat: { needs: [] },
  untap: { needs: ['to'] },
  recolor: { needs: ['to', 'color'] },
  becomeLandType: { needs: ['to', 'land'] },
  becomeCopy: { needs: [] },
  exchangeWith: { needs: ['to'] },
  swapSides: { needs: [] },
  skipTurn: { needs: [] },
  sacrificeAtCleanup: { needs: [] },
  counterIt: { needs: [] },
  turnAround: { needs: ['to'] },
  turnAway: { needs: ['to'] },
  returnLand: { needs: [], may: ['who'] },
  payOrSacrifice: { needs: [] },
  cache: { needs: ['amount'] },
  intuition: { needs: ['amount'] },
  exileLands: { needs: [] },
  ransack: { needs: ['amount'] },
  foretell: { needs: [] },
  look: { needs: [], may: ['who'] },
  exile: { needs: ['to'] },
  ransom: { needs: ['to', 'price'], may: ['bounce'] },
  cannibalize: { needs: [] },
  feed: { needs: [] },
  extinguish: { needs: [] },
  livingDeath: { needs: [] },
  madden: { needs: [] },
  shedHand: { needs: [] },
  cardToTop: { needs: [], may: ['who'] },
  coinFlip: { needs: [], may: ['win', 'lose'] },
  doom: { needs: ['to'] },
  skipUntap: { needs: [] },
  mustBlock: { needs: ['to'], may: ['me'] },
  lureBlock: { needs: [] },
  putLand: { needs: [] },
  manabond: { needs: [] },
  lookTop: { needs: ['amount'] },
  sortTop: { needs: ['amount'] },
  tutorCreature: { needs: [] },
  reap: { needs: [] },
  lend: { needs: ['to', 'ability'] },
  cantBlockSource: { needs: ['to'] },
  flipForBlockers: { needs: [] },
  noRegeneration: { needs: ['to'] },
  deadshot: { needs: [] },
  assassinate: { needs: ['to'] },
  infest: { needs: ['to', 'token', 'amount'] },
  pandemonium: { needs: [] },
  paroxysm: { needs: [] },
  sacrificeUnless: { needs: ['land', 'amount'] },
  newHand: { needs: [], may: ['who'] },
  destroyAndDefect: { needs: ['to'] },
  gatherCounters: { needs: [] },
  defect: { needs: [] },
  stash: { needs: ['to'] },
  unstash: { needs: [], may: ['under'] },
  grind: { needs: ['to'] },
  excavate: { needs: ['to'] },
  sculpt: { needs: [] },
  echo: { needs: [] },
  lobotomy: { needs: ['to'] },
  grimoire: { needs: [] },
  rack: { needs: [] },
  vhati: { needs: ['to'] },
  devour: { needs: [] },
  diamond: { needs: [] },
  guild: { needs: [] },
  labToken: { needs: ['token'] },
  // The steps after it are for "If you do".
  sacrificeSelf: { needs: [] },
  // Urza's block. `reveal` and `sacrificeAny` run their own steps with the number as x.
  reveal: { needs: ['of', 'steps'] },
  counterUnless: { needs: ['amount'] },
  sacrificeAny: { needs: ['of', 'steps'] },
  takeBack: { needs: ['amount'] },
  persecute: { needs: [] },
  purge: { needs: ['to'] },
  animateTurn: { needs: [], may: ['power', 'toughness', 'amount', 'color', 'subtype', 'keywords', 'gains', 'artifact'] },
  switchSize: { needs: ['to'] },
  // Urza's block, the white cards with a rule of their own.
  rector: { needs: [] },
  catastrophe: { needs: [] },
  flicker: { needs: ['to'] },
  planarBirth: { needs: [] },
  replenish: { needs: [] },
  fetchDead: { needs: [] },
  humble: { needs: ['to'] },
  petrify: { needs: ['to'] },
  // Urza's block, the blue cards with a rule of their own.
  dressSelf: { needs: ['from'] },
  resize: { needs: ['amount'] },
  auraFlux: { needs: [] },
  stealEnchantments: { needs: [] },
  curfew: { needs: [] },
  disappear: { needs: [] },
  donate: { needs: ['to'] },
  exhaust: { needs: [] },
  skipDraw: { needs: [] },
  drake: { needs: [] },
  hostToll: { needs: [] },
  rayne: { needs: [] },
  showAndTell: { needs: [] },
  peekHand: { needs: [] },
  scryingGlass: { needs: [] },
  tinker: { needs: [] },
  winds: { needs: [] },
  turnabout: { needs: [] },
  // Urza's block, the black cards with a rule of their own.
  necromancy: { needs: ['to'] },
  enthrall: { needs: ['to'] },
  servitudeEnds: { needs: [] },
  servitudeLeaves: { needs: [] },
  chooseType: { needs: [] },
  exhume: { needs: [] },
  illGotten: { needs: [] },
  restless: { needs: [] },
  snatch: { needs: [] },
  snatchBack: { needs: [] },
  muck: { needs: [] },
  beetles: { needs: [] },
  contaminationToll: { needs: [] },
  forfeit: { needs: ['amount'] },
  doomAfterCombat: { needs: [] },
  victimize: { needs: [] },
  taint: { needs: [] },
  // Urza's block, the red cards with a rule of their own.
  falter: { needs: [] },
  gamble: { needs: [] },
  putFromHand: { needs: [], may: ['subtype', 'creature', 'artifact', 'sneak'] },
  // Urza's block, artifacts and lands.
  trumpet: { needs: [] },
  sacrificeForLife: { needs: [] },
  regrowEnchantments: { needs: [] },
  ignoreDamping: { needs: [] },
  discardHand: { needs: [] },
  awakenArtifact: { needs: [] },
  lifeline: { needs: [] },
  blossom: { needs: ['amount'] },
  mayAttack: { needs: [] },
  weigh: { needs: [] },
  payAnyLife: { needs: [] },
  minion: { needs: [] },
  keg: { needs: ['amount'] },
  scythe: { needs: [] },
  aperture: { needs: [] },
  recycleGraveyard: { needs: [] },
  feedCard: { needs: [] },
  smoke: { needs: [] },
  umbilicus: { needs: [] },
  anyoneSacrificesLand: { needs: [] }, // Urza's block, green
  carpet: { needs: [] },
  enchantmentsToTop: { needs: [] },
  pastBlockers: { needs: [] },
  mayDraw: { needs: [], may: ['who'] },
  gamekeeper: { needs: [] },
  sacrificeEnchantmentOrSelf: { needs: [] },
  rebirth: { needs: [] },
  clearFungus: { needs: [] },
  stripAuras: { needs: [] },
  destroyHost: { needs: [] },
  weld: { needs: [] },
  incendiary: { needs: [] },
  sacrificeLand: { needs: ['who'] },
  shockBlockers: { needs: [] },
  returnSelf: { needs: [] },
  meltdown: { needs: ['amount'] },
  hydraBurst: { needs: [] },
  parch: { needs: [] },
  outmaneuver: { needs: [] },
  razeNamed: { needs: [] },
  wildfire: { needs: [] },
  // Steps for a second target.
  thenAim: { needs: ['aim', 'steps'], may: ['ask'] },
};

const WHO = ['caster', 'opponent', 'target', 'eventPlayer', 'targetOwner', 'deadController', 'eventController'];
/** Amounts that are counted as the spell or ability resolves. `{ count: group, times? }`, `{ buried: name, plus }`, `{ counters: kind }` and `{ perRemoved: n }` are others. */
const COUNTED = ['x', 'sacrificedPower', 'sacrificedToughness', 'targetHand', 'targetValue', 'eventAmount', 'attackers', 'ownCounters', 'ownHand', 'share', 'eventToughness', 'sacrificedValue', 'handLead', 'discardedValue', 'eventFungus', 'pages', 'petals', 'fuses', 'handOverFour', 'handUnderThree'];

/** Every list of steps on a card: [{ where, steps, aim }]. */
export function scriptsOf(card) {
  return [
    // A counterspell's steps come after it has countered (Dismiss).
    ['script', 'counter'].includes(card.effect) && (card.steps || card.effect === 'script') && { where: 'spell', steps: card.steps, aim: card.aim },
    ...[card.activated, ...(card.activatedAbilities ?? [])].map(a => a?.effect === 'script' && { where: 'ability', steps: a.steps, aim: a.aim }),
    ...(card.triggeredAbilities ?? []).map(t => t.effect?.type === 'script' && { where: 'trigger', steps: t.effect.steps, aim: t.effect.aim }),
    // "You may ...": the yes of the question has the steps.
    ...(card.triggeredAbilities ?? []).flatMap(t => (t.effect?.options ?? []).map(o => o.effect?.type === 'script' && { where: 'trigger', steps: o.effect.steps })),
    card.lordSideAbility?.effect === 'script' && { where: 'ability', steps: card.lordSideAbility.steps, aim: card.lordSideAbility.aim },
    card.mod?.lends?.effect === 'script' && { where: 'ability', steps: card.mod.lends.steps, aim: card.mod.lends.aim },
    card.mod?.whenHostDies && { where: 'trigger', steps: card.mod.whenHostDies },
  ].filter(Boolean);
}

/** What is wrong with a card's scripts, as sentences. Empty if nothing is. */
export function scriptErrors(card) {
  const errors = [];
  for (const { where, steps, aim } of scriptsOf(card)) {
    const bad = text => errors.push(`${card.id}: ${where}: ${text}`);
    if (aim !== undefined && !AIMS.includes(aim)) bad(`unknown aim ${aim}`);
    if (!Array.isArray(steps) || !steps.length) { bad('no steps'); continue; }
    for (const step of steps.flatMap(s => [s, ...(s.win ?? []), ...(s.lose ?? []), ...(['reveal', 'sacrificeAny', 'upTo'].includes(s.op) ? s.steps ?? [] : [])])) {
      const op = OPS[step.op];
      if (!op) { bad(`unknown op ${step.op}`); continue; }
      const known = ['op', ...op.needs, ...(op.may ?? [])];
      for (const field of Object.keys(step)) if (!known.includes(field)) bad(`${step.op} has no field ${field}`);
      for (const field of op.needs) if (step[field] === undefined) bad(`${step.op} needs ${field}`);
      if (step.amount !== undefined && !COUNTED.includes(step.amount) && !step.amount.count && !step.amount.buried && !step.amount.counters && !step.amount.perRemoved && !step.amount.auraCounters && !Number.isInteger(step.amount)) bad(`amount ${step.amount}`);
      if (step.who !== undefined && !WHO.includes(step.who)) bad(`who ${step.who}`);
      const usesTarget = step.to === 'target' || step.who === 'target';
      // "Up to X" gives its own steps their target.
      const chosen = steps.some(s => s.op === 'upTo' && s.steps?.includes(step));
      if (usesTarget && !aim && !chosen) bad(`${step.op} uses a target, but there is no aim`);
    }
  }
  return errors;
}

/** What one use of this ability adds to its own source, or null if it does anything else. */
export function selfPumpOf(ability) {
  if (ability?.effect !== 'script' || !ability.steps.every(s => s.op === 'pump' && s.to === 'self')) return null;
  return ability.steps.reduce((sum, s) => ({ power: sum.power + (s.power ?? 0), toughness: sum.toughness + (s.toughness ?? 0) }), { power: 0, toughness: 0 });
}
