// src/session/ascent.js
// The Ascent: a short campaign along paths instead of across the open land. Five acts, one for each
// mage, who waits at the end of theirs. docs/SYSTEMS.md, Section 35.
//
// It offers a host what campaign.js does, so the same windows, duels and save files serve both. The
// view has `act` in it, with the land and its stops, and travel(id) goes to the next one.
//
// All state is plain data here too: the open page is a name in `pages` and its arguments, and what a
// duel changes follows from the stop it was fought at.

import { CASTLE_NAMES, COLORS, MAGE_NAMES, MAGE_TITLES, pickMonster } from '../engine/MapGenerator.js';
import { isCre, isLand } from '../engine/DuelCore.js';
import DIFFICULTIES, { COLOR_LAND, RARITY_WEIGHTS } from '../data/difficulties.js';
import { ARCHETYPES } from '../data/cards.js';
import { deckIn } from '../data/decksSpectralChaos.js';
import { CARD_SETS } from '../data/cardSets.js';
import { LEVELS, numbersAt } from './ascentLevels.js';
import { COLOR_NAMES, balanceChoice, basicOf, colorLine, isBasic, landFor, mixedLands } from './lands.js';
import { LANDS, createAct } from './ascentMap.js';
import { themesIn } from './ascentThemes.js';
import { aboutOf, cardPrice, modifierOf, stacks } from './campaignPlaces.js';
import { CARDS, poolFor } from './cardPool.js';
import { createSeededRandom } from './seededRandom.js';
import { LONELY } from './startingDeck.js';

const FORMAT = 1;
const ACTS = COLORS.length;
/** The campaign's difficulty that all numbers start from. The levels take the place of the others. */
const BASE = 'APPRENTICE';

export const RELICS = {
  focus: { name: "Mage's Focus", desc: 'You start each duel with 1 more card.' },
  amulet: { name: 'Amulet of Life', desc: '5 more life.' },
  chalice: { name: 'Silver Chalice', desc: 'You recover 4 more life after each duel you win.' },
  horn: { name: 'War Horn', desc: 'Your opponents start with 3 less life, except the mages.' },
  purse: { name: 'Deep Purse', desc: 'You find half as much gold again.' },
  lens: { name: "Seer's Lens", desc: 'You choose from one more card.' },
  bedroll: { name: 'Warm Bedroll', desc: 'A camp heals you fully.' },
  ledger: { name: "Merchant's Ledger", desc: 'Everything in shops costs a quarter less.' },
  heart: { name: 'Heart of the Land', desc: 'Your maximum life rises by 4 for each mage you defeat.' },
  scale: { name: 'Dragon Scale', desc: 'The mages start with 4 less life.' },
  feather: { name: 'Phoenix Feather', desc: 'You can survive one more defeat.' },
  mirror: { name: 'Cracked Mirror', desc: 'Once at each choice of cards, you can look for others.' },
  satchel: { name: 'Scroll Satchel', desc: 'You can carry 3 more scrolls.' },
  quill: { name: "Scribe's Quill", desc: 'You find a scroll after every duel you win.' },
};

/** What a fallen mage leaves behind. They are strong, and each of them asks for something. fits: when it can be on offer. */
export const GREAT_RELICS = {
  crown: { name: 'Crown of Insight', desc: 'You start each duel with 2 more cards. Your opponents start with 4 more life.' },
  giant: { name: "Giant's Heart", desc: '15 more life. Camps no longer heal you.' },
  seal: { name: "Merchant Prince's Seal", desc: "Everything in shops costs half. You can't carry scrolls." },
  mask: { name: "Headhunter's Mask", desc: 'Your opponents start with a quarter less life. You can survive one defeat less.', fits: run => run.left > 1 },
  prism: { name: 'Chaos Prism', desc: 'Every common card of your deck becomes a better one, but you can\'t say which. You find half as much gold.' },
  idol: { name: 'Blood Idol', desc: 'You recover 8 more life after each duel you win. You have 8 less life.', fits: run => run.you.maxLife > 18 },
  codex: { name: 'Forbidden Codex', desc: 'Rare cards turn up three times as often. You choose from one card less.' },
  bowl: { name: "Hermit's Bowl", desc: 'Whenever you could take a card and take none, your maximum life rises by 3. Shops sell you no cards.' },
};
const ALL_RELICS = { ...RELICS, ...GREAT_RELICS };

/**
 * Each works once, and is read before a duel. read: what it changes about the enemy, as the encounter page has them.
 * fits: which enemies it can be read against, if not all. anywhere: it can be read on the way, too.
 */
export const SCROLLS = {
  fire: { name: 'Scroll of Fire', desc: 'Your opponent starts with 5 less life.', read: foe => ({ life: Math.max(1, foe.life - 5) }) },
  insight: { name: 'Scroll of Insight', desc: 'You start with 2 more cards.', read: foe => ({ extra: (foe.extra ?? 0) + 2 }) },
  calling: { name: 'Scroll of Calling', desc: 'You pick the first card of your opening hand, and keep that hand.', fits: foe => !foe.first },
  healing: { name: 'Scroll of Healing', desc: 'You recover 12 life.', anywhere: true },
  silence: { name: 'Scroll of Silence', desc: "A mage's castle has no power over the duel.", fits: foe => Boolean(foe.mod), read: () => ({ mod: null }) },
  mist: { name: 'Scroll of Mist', desc: 'You slip past, without a fight and without a reward. No mage falls for it.', fits: (_, kind) => kind !== 'castle' },
};

const SIGHTS = {
  fight: foe => foe.name, lair: foe => `${foe.name}'s lair`, castle: null, event: () => 'Ruins', shop: () => 'Shop', camp: () => 'Camp', treasure: () => 'Treasure', shore: () => 'Shore',
};

/** The cards of the decks that aren't after an original one. Most of the thousand others do little on their own. */
const proven = new Set(Object.values(ARCHETYPES).filter(a => !a.from && !a.set).flatMap(a => a.deck));
const PROVEN = poolFor(false).filter(c => proven.has(c.id));
/** What the first deck is drawn from: without cards that often have nothing to do, and with more for the colors that lack choice. */
const IDLE = ['disenchant', 'holy_armor', 'tranquility', 'dark_ritual', 'animate_dead', 'pestilence'];
const PLAIN = ['pikemen', 'moorish_cavalry', 'thunder_spirit', 'amrou_kithkin', 'keepers_of_the_faith', 'spirit_link', 'divine_transformation', 'morale',
  'scathe_zombies', 'erg_raiders', 'hasran_ogress', 'headless_horseman', 'unholy_strength', 'durkwood_boars', 'ironroot_treefolk'];
/** White and black win far fewer first duels than the others with what chance gives them, so they always have these. */
const CORE = {
  W: ['swords_to_plowshares', 'swords_to_plowshares', 'white_knight', 'white_knight', 'savannah_lions', 'savannah_lions', 'serra_angel'],
  B: ['terror', 'terror', 'drain_life', 'black_knight', 'black_knight', 'sengir_vampire', 'sengir_vampire'],
};
const FIRST = [...PROVEN.filter(c => !IDLE.includes(c.id)), ...PLAIN.map(id => CARDS.get(id)).filter(c => !proven.has(c.id))];

const SPECTRAL_IDLE = ['disenchant_spectral', 'fizzle', 'phantasmal_terrain_spectral', 'tempest', 'hanging_vines', 'wildfire_spectral', 'twiddlebug', 'illusion', 'mental_agility'];

/** The same for each card set: the cards in the decks of its enemies, what the first deck is drawn from, and what it always has. */
const DEALS = {
  CLASSIC: { proven: PROVEN, first: FIRST, core: CORE },
  SPECTRAL_CHAOS: {
    proven: poolFor(false, 'SPECTRAL_CHAOS').filter(c => Object.values(ARCHETYPES).some(a => a.set === 'SPECTRAL_CHAOS' && a.deck.includes(c.id))),
    first: poolFor(false, 'SPECTRAL_CHAOS').filter(c => !LONELY.has(c.id) && !SPECTRAL_IDLE.includes(c.id)),
    // Without these, blue, black and green won 54 to 60% of their first duels in tests, and white and red 79 to 90%. With them it is 71 to 77%.
    core: {
      U: ['psionic_surge', 'psionic_surge', 'psionic_surge', 'imprison_spectral', 'ravenous_shark', 'ravenous_shark', 'ravenous_shark', 'ravenous_shark', 'refraction_beast', 'refraction_beast', 'refraction_beast'],
      B: ['injury', 'injury', 'injury', 'giant_bat', 'vampire_bat', 'vampire_bat', 'graveyard_vulture', 'graveyard_vulture', 'graveyard_vulture', 'floating_skull', 'shadow', 'shadow'],
      G: ['lemming', 'lemming', 'lemming', 'frinn_jee_archer', 'frinn_jee_archer', 'frinn_jee_archer', 'craw_chameleon', 'craw_chameleon', 'spider_monkey', 'spider_monkey'],
    },
  },
};

/** The rule of a mage's castle. Karag has so little life here that Inferno would beat him for the player, so it spares him. */
const powerOf = color => (color === 'R' ? { ...modifierOf('R'), desc: 'At the end of each turn, you take 1 damage.', sparesMage: true } : modifierOf(color));

/** The life of an enemy at a stop, before any relic. */
function lifeAt(numbers, act, kind, tier, mage) {
  const { tierLife, bossBase, bossPerKill } = DIFFICULTIES[BASE];
  const usual = kind === 'castle' ? bossBase + act * bossPerKill : tierLife[tier - 1] + (kind === 'lair' ? numbers.lairLife : 0);
  const more = { castle: numbers.mageMore, lair: numbers.lairMore, fight: numbers.enemyMore }[kind];
  return Math.round(usual * numbers.strength[Math.min(act, ACTS - 1)] * (numbers.mageLife[mage] ?? 1)) + more;
}

export function createAscent() {
  let run = null;

  const roll = n => Math.floor(run.random() * n);
  const pick = list => list[roll(list.length)];
  const say = (text, tone = 'info') => { run.news.push({ text, tone }); };
  const owns = relic => run.relics.includes(relic);
  const show = (name, ...about) => { run.page = [name, ...about]; };
  const close = () => { run.page = null; };
  const open = () => run.page && pages[run.page[0]](...run.page.slice(1));

  const stopOf = id => run.act.stops.find(s => s.id === id);
  const here = () => stopOf(run.at);
  const colorOf = () => run.act.color;
  const rules = () => numbersAt(run.level);

  // -- What the player owns ------------------------------------------------------

  const heal = life => {
    const before = run.you.life;
    run.you.life = Math.min(run.you.maxLife, before + life);
    return run.you.life - before;
  };
  const earn = gold => {
    const all = Math.round(gold * rules().found * (owns('purse') ? 1.5 : 1) * (owns('prism') ? 0.5 : 1));
    run.you.gold += all;
    return all;
  };
  const price = gold => Math.round(gold * rules().prices * (owns('ledger') ? 0.75 : 1) * (owns('seal') ? 0.5 : 1));

  /** A card joins the deck, along with a land to cast it once the deck runs short of them. */
  function add(card) {
    run.deck.push(card.id);
    const lands = run.deck.filter(id => isLand(CARDS.get(id))).length;
    const short = !isLand(card) && lands < run.deck.length * rules().landShare;
    const land = short && landFor(run.deck, run.you.color);
    if (land) run.deck.push(land.id);
    say(`${card.name} joins your deck${land ? `, and a land with it: ${land.name}` : ''}.`, 'good');
  }

  function forget(id) {
    run.deck.splice(run.deck.indexOf(id), 1);
    say(`You forget ${CARDS.get(id).name}.`);
  }

  /** More life for good, or less. */
  const toughen = life => { run.you.maxLife += life; run.you.life += life; };
  const weaken = life => { run.you.maxLife -= life; run.you.life = Math.min(run.you.life, run.you.maxLife); };

  function take(relic) {
    run.relics.push(relic);
    if (relic === 'amulet') toughen(5);
    if (relic === 'feather') run.left++;
    if (relic === 'giant') toughen(15);
    if (relic === 'mask') run.left--;
    if (relic === 'idol') weaken(8);
    if (relic === 'seal') run.scrolls = [];
    if (relic === 'prism') run.deck = run.deck.map(id => (CARDS.get(id).rarity !== 'C' || isLand(CARDS.get(id)) ? id : offer(1, { U: 3, R: 1 })[0]));
    say(`You find ${ALL_RELICS[relic].name}. ${ALL_RELICS[relic].desc}`, 'good');
  }
  const unknown = () => Object.keys(RELICS).filter(id => !owns(id));

  /** Some of what the mages leave behind. */
  function spoils(count) {
    const free = Object.keys(GREAT_RELICS).filter(id => !owns(id) && (GREAT_RELICS[id].fits?.(run) ?? true));
    const found = [];
    while (found.length < count && free.length) found.push(...free.splice(roll(free.length), 1));
    return found;
  }

  const room = () => !owns('seal') && run.scrolls.length < rules().scrolls + (owns('satchel') ? 3 : 0);
  function find(scroll) {
    const { name, desc } = SCROLLS[scroll];
    if (room()) { run.scrolls.push(scroll); say(`You find a ${name}. ${desc}`, 'good'); } else say(`You find a ${name}, but can't carry any more.`);
  }
  const anyScroll = () => pick(Object.keys(SCROLLS));
  /** A scroll crumbles once it is read. */
  function use(scroll) {
    run.scrolls.splice(run.scrolls.indexOf(scroll), 1);
    if (scroll === 'healing') say(`You recover ${heal(12)} life.`, 'good');
  }
  const kinds = () => [...new Set(run.scrolls)];

  /** The deck to set out with: small, in one color, and with nothing in it that needs a second look. */
  function firstDeck(color) {
    const { first, core: always } = DEALS[run.cards];
    const core = always[color] ?? [];
    const deck = [...Array(rules().lands).fill(COLOR_LAND[color]), ...core];
    const had = core.filter(id => isCre(CARDS.get(id))).length;
    const draw = (count, fits) => {
      for (let i = 0; i < count; i++) {
        const most = c => (c.rarity === 'C' ? 2 : 1);
        const free = c => c.color === color && c.rarity !== 'R' && deck.filter(id => id === c.id).length < most(c);
        // Not every color has enough of both. Then it is any proven card, or in the end any creature.
        const among = [first.filter(c => free(c) && fits(c)), first.filter(free), poolFor(false, run.cards).filter(c => free(c) && isCre(c))].find(l => l.length);
        // Commons turn up twice as often.
        deck.push(pick(among.flatMap(c => Array(most(c)).fill(c))).id);
      }
    };
    draw(rules().creatures - had, isCre);
    draw(rules().spells - (core.length - had), c => !isCre(c));
    return deck;
  }

  const themes = () => themesIn(run.cards)[run.you.color];
  const themeOf = id => Object.keys(themes()).find(name => themes()[name].includes(id));
  const inTheme = name => run.deck.filter(id => themes()[name].includes(id)).length;
  /** A card's weight among others, by how rare it is. */
  const weightIn = rarities => c => (rarities[c.rarity] ?? 0) * (c.rarity === 'R' ? rules().rares * (owns('codex') ? 3 : 1) * (c.veryRare ? 0.5 : 1) : 1);
  /** One of the list, or nothing if it has none of these rarities. */
  function draw(list, weight) {
    let left = run.random() * list.reduce((sum, c) => sum + weight(c), 0);
    return list.find(c => (left -= weight(c)) < 0);
  }
  /** A card of one of the color's themes. The more cards of a theme the deck has, the more often it comes up. */
  function themed(rarities, found, name = draw(Object.keys(themes()), n => 1 + inTheme(n))) {
    return draw(themes()[name].map(id => CARDS.get(id)).filter(c => !found.includes(c)), weightIn(rarities));
  }

  /** Which colors a card on offer has: those of the player's first color, or half as often of the second, or of both. */
  function drawColors() {
    const { you: { color }, second } = run;
    const kind = second ? run.random() : 0;
    if (kind < 0.5) return c => c.color === color;
    if (kind < 0.75) return c => c.color === second;
    return c => c.color.length === 2 && c.color.includes(color) && c.color.includes(second);
  }

  /** Different cards to choose from: of the player's colors, or for any color. */
  function offer(count, rarities = RARITY_WEIGHTS) {
    // A Mox of another color would be no use, or what only helps spells of one.
    const others = COLORS.filter(c => c !== run.you.color && c !== run.second);
    const useless = c => [c.activated?.mana, c.cheapens, c.lifePerSpell].some(color => others.includes(color));
    const found = [];
    while (found.length < count) {
      if (run.random() < rules().themed) {
        const card = themed(rarities, found);
        if (card) { found.push(card); continue; }
      }
      const own = run.random() < 0.8 && drawColors();
      // One in five comes from all the cards there are.
      const among = (run.random() < 0.8 ? DEALS[run.cards].proven : poolFor(false, run.cards)).filter(c => rarities[c.rarity] && !found.includes(c)
        && (own ? own(c) : !c.color && !useless(c)));
      const card = draw(among, weightIn(rarities)) ?? among[0];
      if (card) found.push(card);
    }
    return found.map(c => c.id);
  }
  const choice = () => rules().choice + (owns('lens') ? 1 : 0) - (owns('codex') ? 1 : 0);

  // -- Pages ---------------------------------------------------------------------

  const lifeLine = () => `You have ${run.you.life} of ${run.you.maxLife} life and ${run.you.gold} gold.`;

  function encounter(foe) {
    const readable = kinds().filter(id => (id !== 'healing' || run.you.life < run.you.maxLife) && (SCROLLS[id].fits?.(foe, here().kind) ?? true));
    return {
      kind: 'encounter', title: foe.name, color: colorOf(),
      lines: [
        foe.flavor,
        ...(foe.mod ? [`${foe.mod.name}. ${foe.mod.desc}`] : []),
        `You have ${run.you.life} life. They have ${foe.life}, and their deck is ${ARCHETYPES[foe.deck].name}.`,
        ...(foe.extra ? [`You will start with ${foe.extra} more cards.`] : []),
        ...(foe.first ? [`You will start with ${CARDS.get(foe.first).name} in your hand.`] : []),
        ...readable.map(id => `${SCROLLS[id].name}: ${SCROLLS[id].desc}`),
      ],
      choices: [...readable.map(id => ({ id: `read:${id}`, label: SCROLLS[id].name, do() {
        if (id === 'calling') { show('call', foe); return; }
        use(id);
        if (id === 'mist') { run.done.push(run.at); say(`${foe.name} never sees you.`); close(); } else show('encounter', { ...foe, ...SCROLLS[id].read?.(foe) });
      } })), { id: 'fight', label: 'Fight', tone: 'fight', do() {
        close();
        const deck = [...run.deck];
        if (foe.first) deck.splice(deck.indexOf(foe.first), 1);
        run.duel = {
          seed: foe.seed, opponent: foe.deck, foe: foe.name, opponentLife: foe.life, playerDeck: deck, life: run.you.life, binderIds: [],
          ...(foe.first && { hand: [foe.first] }), castleMod: foe.mod ?? undefined, handBonus: (owns('focus') ? 1 : 0) + (owns('crown') ? 2 : 0) + (foe.extra ?? 0), ante: false, ruleset: run.ruleset,
          field: here().kind === 'castle' ? 'CASTLE' : here().kind === 'lair' ? 'DUNGEON' : LANDS[colorOf()], fieldColor: run.final ? null : colorOf(),
        };
      } }],
    };
  }

  /** With what the player's relics do about it. */
  function changed(life, kind) {
    const less = kind === 'castle' ? (owns('scale') ? 4 : 0) : (owns('horn') ? 3 : 0);
    const share = (owns('mask') ? 0.75 : 1) * (run.easy && run.number === 0 && kind === 'fight' ? 0.5 : 1);
    return Math.max(1, Math.round((life + (owns('crown') ? 4 : 0) - less) * share));
  }
  const lifeOf = ({ kind, foe }) => changed(lifeAt(rules(), run.number, kind, foe.tier, kind === 'castle' ? colorOf() : null), kind);

  function challenge(stop) {
    const { kind, foe } = stop;
    const life = lifeOf(stop);
    const flavor = kind === 'castle' ? `${MAGE_TITLES[colorOf()]}, at home in the ${CASTLE_NAMES[colorOf()]}.`.replace(/^t/, 'T')
      : kind === 'lair' || foe.prize ? 'A relic is yours if you win.' : 'It stands in your way.';
    show('encounter', { ...foe, seed: roll(2 ** 31), life, flavor, mod: kind === 'castle' || (kind === 'lair' && rules().lairPower) ? powerOf(colorOf()) : undefined });
  }

  /** The last one, on the highest level. He has no castle of his own, so no rule changes. */
  function faceArzakon() {
    run.final = true;
    const life = changed(lifeAt(rules(), ACTS, 'castle'), 'castle');
    show('encounter', { name: 'Arzakon', deck: deckIn(run.cards, 'FIVE_COLOR_BOMB'), seed: roll(2 ** 31), life, flavor: 'He commands all five colors, and he has watched you all the way.' });
  }

  /** Cards to take one of, after a duel or from a chest. then: the page that follows, if any. */
  function reward(title, line, cards, then, rarities, looked = false) {
    const on = () => { if (then) show(...then); else close(); };
    return {
      kind: 'reward', title, color: colorOf(), lines: [line, 'Take one card for your deck.'],
      cards: cards.map(id => ({ id, card: id, label: themeOf(id), do() { add(CARDS.get(id)); on(); } })),
      choices: [
        ...(owns('mirror') && !looked ? [{ id: 'mirror', label: 'Look for others', do: () => show('reward', title, line, offer(cards.length, rarities), then, rarities, true) }] : []),
        { id: 'skip', label: owns('bowl') ? 'Take none, for 3 maximum life' : 'Take none', do() { if (owns('bowl')) { toughen(3); say('Your maximum life rises by 3.', 'good'); } on(); } },
      ],
    };
  }

  /** A duel is lost, and with it half the player's life. Whoever won still stands in the way. */
  const defeat = name => ({
    kind: 'defeat', title: 'Defeat', color: colorOf(),
    lines: [
      `${name} leaves you for dead. You come to with ${run.you.life} life${run.final ? '' : ', a little way back'}.`,
      run.left === 1 ? 'You will not get up again next time.' : `You can survive ${run.left - 1} more ${run.left === 2 ? 'defeat' : 'defeats'}.`,
    ],
    choices: [{ id: 'up', label: 'Get up', do: () => (run.final ? faceArzakon() : close()) }],
  });

  /** The act is won. The next land is made here, so that this one stays on the screen until then. */
  function victory() {
    const last = run.number === ACTS - 1;
    const { rest, arzakon } = rules();
    const resting = `You rest until ${rest < 1 ? 'most of' : 'all'} your wounds have healed`;
    return {
      kind: 'victory', title: `${MAGE_NAMES[colorOf()]} is defeated`, color: colorOf(),
      lines: last ? ['All five mages are gone.', ...(arzakon ? ['And yet someone claps, slowly, at the end of the hall.', `${resting}. Then you go and see.`] : [])] : [`${ACTS - 1 - run.number} ${run.number === ACTS - 2 ? 'mage remains' : 'mages remain'}.`, `${resting}, and sail on.`],
      choices: [{ id: 'on', label: 'Carry on', do() {
        if (last && !arzakon) { finish(true); return; }
        heal(Math.ceil((run.you.maxLife - run.you.life) * rest));
        if (last) { faceArzakon(); return; }
        run.number++;
        land();
        close();
      } }],
    };
  }

  /** After the first mage, a card set with many cards of two colors offers a second one. */
  const after = () => show(CARD_SETS[run.cards].pairs && run.defeated.length === 1 && !run.second ? 'second' : 'victory');
  const second = () => ({
    kind: 'second', title: 'A second color', color: colorOf(),
    lines: ['Another magic is open to you now, next to your own.', 'You get 3 basic lands of it, and from now on you find cards of that color, and of both together.'],
    choices: [
      ...COLORS.filter(c => c !== run.you.color).map(c => ({ id: c, label: COLOR_NAMES[c], do() {
        run.second = c;
        const land = basicOf(c);
        run.deck.push(land.id, land.id, land.id);
        say(`${COLOR_NAMES[c]} is your second color. 3 cards join your deck: ${land.name}.`, 'good');
        show('victory');
      } })),
      { id: 'skip', label: `Only ${COLOR_NAMES[run.you.color].toLowerCase()}`, do: () => show('victory') },
    ],
  });

  /** The mage's own relics. ids: those on offer. */
  const spoil = ids => ({
    kind: 'spoils', title: 'What the mage left behind', color: colorOf(),
    lines: ['Take one of them, with all that comes with it.', ...ids.map(id => `${GREAT_RELICS[id].name}: ${GREAT_RELICS[id].desc}`)],
    choices: [
      ...ids.map(id => ({ id, label: GREAT_RELICS[id].name, do() { take(id); after(); } })),
      { id: 'skip', label: 'Take none', do: after },
    ],
  });

  /** What the player can ask for before they set out: something simple, something for the deck, or something with a price. */
  const GIFTS = {
    life: { label: '6 more life', desc: 'Your maximum life rises by 6.', do() { toughen(6); close(); } },
    gold: { label: '100 gold', desc: 'The first shop will be glad to see you.', do() { run.you.gold += 100; close(); } },
    forget: { label: 'Forget 2 cards', desc: 'You say which.', do: () => show('drop', 0, run.page, 1) },
    scrolls: { label: 'Scrolls', desc: 'As many as you can carry.', do() { while (room()) find(anyScroll()); close(); } },
    easy: { label: 'A quiet land', desc: 'In the first land, enemies on the way start with half their life.', do() { run.easy = true; close(); } },
    rare: { label: 'A rare card', desc: 'You choose from three.', do: () => show('reward', 'Before you set out', 'All of them are rare.', offer(3, { R: 1 }), null, { R: 1 }) },
    theme: { do(name) {
      const found = [];
      while (found.length < 3) found.push(themed({ C: 2, U: 2, R: 1 }, found, name));
      found.forEach(add);
      close();
    } },
    relic: { label: 'A relic', desc: 'You have 4 less life for it.', do() { weaken(4); take(pick(unknown())); close(); } },
    great: { label: "A mage's relic", desc: "You can't say which, and you can survive one defeat less.", do() { run.left--; take(spoils(1)[0]); close(); } },
  };
  /** asked: ids of GIFTS, with the name of a theme behind theme: */
  const gift = asked => {
    const about = asked.map(id => {
      const [kind, name] = id.split(':');
      return { id, ...GIFTS[kind], ...(name && { label: `3 cards: ${name}`, desc: themes()[name].slice(0, 3).map(c => CARDS.get(c).name).join(', ').concat(' and the like.') }), do: () => GIFTS[kind].do(name) };
    });
    return {
      kind: 'gift', title: 'Before you set out', lines: ['The sea grants one wish to everyone who crosses it.', ...about.map(g => `${g.label}: ${g.desc}`)],
      choices: about.map(({ id, label, do: grant }) => ({ id, label, do: grant })),
    };
  };

  function shop() {
    const { stock } = here();
    const cost = card => price(cardPrice(card) + 10);
    const buy = (gold, act) => () => { run.you.gold -= gold; act(); };
    const forgetting = price(rules().forgetPrice + run.forgotten * rules().forgetMore);
    return {
      kind: 'shop', title: 'Shop',
      lines: [
        lifeLine(), ...stock.relics.map(id => `${RELICS[id].name}: ${RELICS[id].desc}`), ...stock.scrolls.map(id => `${SCROLLS[id].name}: ${SCROLLS[id].desc}`),
        ...(stock.scrolls.length && !room() ? ["You can't carry any more scrolls."] : []),
      ],
      cards: stock.cards.map(id => CARDS.get(id)).map(card => ({
        id: card.id, card: card.id, label: `${cost(card)} gold`, off: run.you.gold < cost(card),
        do: buy(cost(card), () => { stock.cards.splice(stock.cards.indexOf(card.id), 1); add(card); }),
      })),
      choices: [
        // First, because the first button is the chosen one. This only opens a page, so one press too many buys nothing.
        { id: 'forget', label: `Forget a card, ${forgetting} gold`, off: run.you.gold < forgetting, do: () => show('drop', forgetting, ['shop']) },
        ...stock.relics.map(id => ({
          id: `relic:${id}`, label: `${RELICS[id].name}, ${price(rules().relicPrice)} gold`, off: run.you.gold < price(rules().relicPrice),
          do: buy(price(rules().relicPrice), () => { stock.relics.splice(stock.relics.indexOf(id), 1); take(id); }),
        })),
        ...stock.scrolls.map(id => ({
          id: `scroll:${id}`, label: `${SCROLLS[id].name}, ${price(rules().scrollPrice)} gold`, off: run.you.gold < price(rules().scrollPrice) || !room(),
          do: buy(price(rules().scrollPrice), () => { stock.scrolls.splice(stock.scrolls.indexOf(id), 1); find(id); }),
        })),
        { id: 'leave', label: 'Leave', tone: 'leave', do: close },
      ],
    };
  }

  function camp() {
    const life = owns('bedroll') ? run.you.maxLife : Math.ceil(run.you.maxLife * rules().camp);
    const gain = Math.min(life, run.you.maxLife - run.you.life);
    return {
      kind: 'camp', title: 'Camp', lines: ['A fire, and nobody else for miles.', lifeLine(), ...(owns('giant') ? [`${GREAT_RELICS.giant.name} beats too loudly to sleep.`] : [])],
      choices: [
        { id: 'rest', label: gain ? `Rest, ${gain} life` : 'Rest', off: owns('giant'), do() { heal(life); say(`You sleep well. ${run.you.life} life.`, 'good'); close(); } },
        { id: 'forget', label: 'Forget a card', do: () => show('drop', 0, ['camp']) },
      ],
    };
  }

  /** Every card of the deck, as something to look at or to pick from. */
  /** The deck, with its basic lands apart: they come and go as the player likes. A land of an ascension level stays. */
  function lands() {
    const { deck, curse, second, you: { color } } = run;
    const colors = COLORS.filter(c => c === color || c === second || deck.some(id => !isLand(CARDS.get(id)) && CARDS.get(id).color?.includes(c)));
    const [basics, others] = [true, false].map(basic => spread().filter(c => isBasic(c.id) === basic));
    return [
      ...colors.map(basicOf).map(land => ({ id: `in:${land.id}`, card: land.id, group: 'Basic lands: add one or take one out', label: 'Add', about: aboutOf(land), do() { deck.push(land.id); } })),
      ...basics.map(c => ({ ...c, id: `out:${c.id}`, group: 'Basic lands: add one or take one out', label: 'Take out', fixed: false, off: c.id === curse && c.copies === 1, do() { deck.splice(deck.lastIndexOf(c.id), 1); } })),
      ...others.map(c => ({ ...c, group: 'Your other cards' })),
    ];
  }

  const spread = picked => stacks(run.deck).map(({ card, copies }) => ({
    id: card.id, card: card.id, copies, about: aboutOf(card), ...(picked ? { do: () => picked(card.id) } : { fixed: true }),
  }));

  /** One card leaves the deck. At a shop that costs gold, and elsewhere the stop. back: the page before. more: how many can follow. */
  const drop = (gold, back, more = 0) => ({
    kind: 'drop', title: 'Forget a card', lines: ['A smaller deck finds its best cards sooner.'],
    cards: spread(id => {
      forget(id);
      if (gold) { run.you.gold -= gold; run.forgotten++; show('shop'); } else if (more) show('drop', 0, null, more - 1); else close();
    }).filter(c => c.id !== run.curse),
    choices: [back ? { id: 'back', label: 'Back', tone: 'leave', do: () => show(...back) } : { id: 'leave', label: 'Enough', tone: 'leave', do: close }],
  });

  const copy = () => ({
    kind: 'copy', title: 'The mirror pool', lines: ['Which card do you hold over the water?'],
    cards: spread(id => { add(CARDS.get(id)); close(); }),
    choices: [{ id: 'back', label: 'Back', tone: 'leave', do: () => show('event', 'mirror') }],
  });

  /** A card becomes another one, more often a better one. */
  const change = () => ({
    kind: 'change', title: 'The moonlit forge', lines: ['Which card do you lay on the anvil?'],
    cards: spread(id => {
      const { rarity } = CARDS.get(id);
      forget(id);
      add(CARDS.get(offer(1, rarity === 'C' ? { U: 1 } : { R: 1 })[0]));
      close();
    }).filter(c => !isLand(CARDS.get(c.card))),
    choices: [{ id: 'back', label: 'Back', tone: 'leave', do: () => show('event', 'forge') }],
  });

  /** Which card starts in the player's hand. */
  const call = foe => ({
    kind: 'call', title: 'Scroll of Calling', lines: ['Which card do you want in your opening hand?'],
    cards: spread(id => { use('calling'); show('encounter', { ...foe, first: id }); }).filter(c => !isLand(CARDS.get(c.card))),
    choices: [{ id: 'back', label: 'Back', tone: 'leave', do: () => show('encounter', foe) }],
  });

  const away = { id: 'leave', label: 'Walk on', tone: 'leave', do: close };
  const hurt = life => { run.you.life -= life; };

  const EVENTS = {
    mirror: () => ({
      title: 'The mirror pool', lines: ['The water shows you as you are, only twice.'],
      choices: [{ id: 'copy', label: 'Copy a card of your deck', do: () => show('copy') }, away],
    }),
    altar: () => ({
      title: 'A stained altar', lines: ['It asks for blood and pays in knowledge.', lifeLine()],
      choices: [{ id: 'bleed', label: 'Give 7 life for a rare card', off: run.you.life <= 7, do() {
        hurt(7);
        show('reward', 'A stained altar', 'The stone is warm.', offer(choice(), { R: 1 }), null, { R: 1 });
      } }, away],
    }),
    grave: () => ({
      title: 'A traveller who came too far', lines: ['A purse, a walking stick, and nobody left to ask.'],
      choices: [
        { id: 'rob', label: 'Take the purse', do() { say(`You take ${earn(35)} gold.`, 'good'); close(); } },
        { id: 'bury', label: 'Bury them', do() { toughen(3); say('Something walks with you from here on. Your maximum life rises by 3.', 'good'); close(); } },
      ],
    }),
    well: () => ({
      title: 'An old well', lines: ['The water smells of iron. It could be medicine.', lifeLine()],
      choices: [{ id: 'drink', label: 'Drink', do() {
        if (run.random() < 0.65) say(`It was medicine. You recover ${heal(12)} life.`, 'good');
        else { const lost = Math.min(4, run.you.life - 1); hurt(lost); say(`It was not. You lose ${lost} life.`, 'bad'); }
        close();
      } }, away],
    }),
    trader: () => ({
      title: 'A trader without a cart', lines: ['"One of your cards for one of mine. You won\'t see mine before."'],
      choices: [{ id: 'trade', label: 'Trade a random card', do() {
        const spells = run.deck.filter(id => !isLand(CARDS.get(id)));
        forget(pick(spells));
        add(CARDS.get(offer(1, { U: 2, R: 1 })[0]));
        close();
      } }, away],
    }),
    desk: () => ({
      title: 'A desk in the open', lines: ['The ink is still wet, but whoever wrote here left in a hurry.'],
      choices: [
        { id: 'scrolls', label: 'Take the scrolls', off: !room(), do() { for (let i = 0; i < 2; i++) find(anyScroll()); close(); } },
        { id: 'inkwell', label: 'Take the silver inkwell', do() { say(`It is worth ${earn(25)} gold.`, 'good'); close(); } },
      ],
    }),
    shrine: () => ({
      title: 'A shrine to forgotten names', lines: ['Whatever is left here, nobody remembers.'],
      choices: [{ id: 'forget', label: 'Leave a card', do: () => show('drop', 0, ['event', 'shrine']) }, away],
    }),
    cups: () => ({
      title: 'A goblin with three cups', lines: ['"Twenty gold! Fifty if you find the pebble!"', lifeLine()],
      choices: [{ id: 'play', label: 'Play for 20 gold', off: run.you.gold < 20, do() {
        run.you.gold -= 20;
        if (run.random() < 0.5) { run.you.gold += 50; say('You find the pebble, and 50 gold.', 'good'); } else say('Under none of the three cups is a pebble.', 'bad');
        close();
      } }, away],
    }),
    hoard: () => ({
      title: 'A dragon, asleep', lines: ['It lies on its hoard. A handful from the edge would never be missed.', lifeLine()],
      choices: [
        { id: 'handful', label: 'Take a handful', do() { say(`You take ${earn(25)} gold.`, 'good'); close(); } },
        { id: 'armful', label: 'Take all you can carry', off: run.you.life <= 9, do() {
          say(`You take ${earn(70)} gold.`, 'good');
          if (run.random() < 0.5) { hurt(9); say('One eye opens. You lose 9 life on the way out.', 'bad'); }
          close();
        } },
      ],
    }),
    library: () => ({
      title: 'A drowned library', lines: ['Most of it is pulp. A shelf at the top is still dry.'],
      choices: [
        { id: 'books', label: 'Search the shelf', do: () => show('reward', 'A drowned library', 'Five pages can still be read.', offer(5), null, RARITY_WEIGHTS) },
        { id: 'scroll', label: 'Take the scroll beside it', off: !room(), do() { find(anyScroll()); close(); } },
      ],
    }),
    duelist: () => ({
      title: 'An old duelist', lines: ['"One duel. If you win, you get what I won from the last one."', `They have a relic with them. ${lifeLine()}`],
      choices: [{ id: 'accept', label: 'Accept', do() {
        // From now on this stop is a fight like any other, also after a defeat.
        const stop = here();
        const { name, archKey } = pickMonster(3, run.random);
        Object.assign(stop, { kind: 'fight', foe: { name, deck: deckIn(run.cards, archKey), tier: 2, prize: true } });
        run.done = run.done.filter(id => id !== stop.id);
        challenge(stop);
      } }, away],
    }),
    spring: () => ({
      title: 'The spring of years', lines: ['It closes every wound, and takes a few years for it.', lifeLine()],
      choices: [{ id: 'bathe', label: 'Bathe, for 2 maximum life', do() { weaken(2); heal(run.you.maxLife); say(`Every wound is closed. ${run.you.life} life.`, 'good'); close(); } }, away],
    }),
    whisper: () => {
      const free = unknown();
      return {
        title: 'A whisper below the floor', lines: ['"I have something you want. You have something I want."', lifeLine()],
        choices: [{ id: 'pact', label: 'A relic, for 5 maximum life', off: !free.length, do() { weaken(5); take(pick(free)); close(); } }, away],
      };
    },
    forge: () => ({
      title: 'The moonlit forge', lines: ['No smith, but the hammer is moving. What it strikes becomes something else, and more often than not something better.'],
      choices: [{ id: 'strike', label: 'Lay a card on the anvil', do: () => show('change') }, away],
    }),
  };
  const event = name => ({ kind: 'event', ...EVENTS[name]() });

  const deck = () => {
    const count = run.deck.filter(id => isLand(CARDS.get(id))).length;
    return {
      kind: 'deck', title: 'Your deck', lines: [`${run.deck.length} cards, ${count} of them lands. Four in ten is a good number.`, colorLine(run.deck), Object.keys(themes()).map(name => `${name}: ${inTheme(name)}`).join('   ')],
      cards: lands(), choices: [balanceChoice(run.deck, run.you.color, better => { run.deck = better; }, run.curse), { id: 'leave', label: 'Done', tone: 'leave', do: close }],
    };
  };
  const relics = () => ({
    kind: 'relics', title: 'Relics', lines: run.relics.map(id => `${ALL_RELICS[id].name}. ${ALL_RELICS[id].desc}`),
    choices: [{ id: 'leave', label: 'Done', tone: 'leave', do: close }],
  });

  const scrolls = () => ({
    kind: 'scrolls', title: 'Scrolls',
    lines: [...kinds().map(id => `${run.scrolls.filter(s => s === id).length > 1 ? `${run.scrolls.filter(s => s === id).length} x ` : ''}${SCROLLS[id].name}. ${SCROLLS[id].desc}`), 'You can read them before a duel.'],
    choices: [
      ...kinds().filter(id => SCROLLS[id].anywhere && run.you.life < run.you.maxLife).map(id => ({ id: `read:${id}`, label: SCROLLS[id].name, do() { use(id); if (!run.scrolls.length) close(); } })),
      { id: 'leave', label: 'Done', tone: 'leave', do: close },
    ],
  });

  const levels = () => ({
    kind: 'levels', title: `Ascension level ${run.level}`, lines: [],
    rows: LEVELS.slice(0, run.level).map(([text], i) => ({ text, note: String(i + 1) })),
    choices: [{ id: 'leave', label: 'Done', tone: 'leave', do: close }],
  });

  /** What the run is worth: [what for, how many]. */
  const merits = () => [
    ...(run.over === 'won' ? [['The Ascent completed', 500]] : []),
    [`Mages defeated: ${run.defeated.length}`, run.defeated.length * 100],
    [`Lairs cleared: ${run.lairs}`, run.lairs * 25],
    [`Other duels won: ${run.wins}`, run.wins * 10],
    [`Relics: ${run.relics.length}`, run.relics.length * 5],
    ...(run.final && run.over === 'won' ? [['Arzakon defeated', 200]] : []),
  ];
  const sum = () => merits().reduce((all, [, worth]) => all + worth, 0);
  /** Each level is worth 5% more. */
  const extra = () => Math.round(sum() * run.level * 0.05);
  const score = () => sum() + extra();
  const over = () => ({
    kind: 'over', title: run.over === 'won' ? 'You have come through' : 'Your ascent ends here',
    lines: [run.over === 'won' ? `Five lands, five castles, and nobody left to stop you. ${run.level < LEVELS.length ? `With this color, ascension level ${run.level + 1} is open to you now.` : 'There is no level above this one.'}` : `Act ${run.number + 1} of ${ACTS}, the land of ${MAGE_NAMES[colorOf()]}.`],
    rows: [...merits().map(([text, worth]) => ({ text, note: String(worth) })), ...(run.level ? [{ text: `Ascension level ${run.level}`, note: String(extra()) }] : []), { text: 'Score', note: String(score()), tone: 'good' }],
    choices: [{ id: 'leave', label: 'Leave', do: close }],
  });
  function finish(won) { run.over = won ? 'won' : 'lost'; show('over'); }

  const pages = { encounter, reward, defeat, victory, shop, camp, drop, copy, change, call, event, gift, spoils: spoil, second, deck, relics, scrolls, levels, over };

  // -- On the way ----------------------------------------------------------------

  /** Makes the land of this act and puts the player on its shore. */
  function land() {
    run.act = createAct(run.number, run.order[run.number], run.random, rules());
    for (const { foe } of run.act.stops) if (foe) foe.deck = deckIn(run.cards, foe.deck);
    run.at = 0;
    run.done = [0];
  }

  /** The player has reached a stop. */
  function arrive(stop) {
    if (stop.foe) { challenge(stop); return; }
    if (stop.kind === 'shop') {
      const free = unknown();
      stop.stock = { cards: owns('bowl') ? [] : offer(rules().shopCards), relics: [], scrolls: [] };
      // The land for both of the player's colors, if the set has one.
      const both = run.second && mixedLands(run.cards, run.you.color).find(c => c.produces.includes(run.second));
      if (both && !owns('bowl')) stop.stock.cards.push(both.id);
      while (stop.stock.relics.length < rules().shopRelics && free.length) stop.stock.relics.push(...free.splice(roll(free.length), 1));
      while (!owns('seal') && stop.stock.scrolls.length < 2) stop.stock.scrolls = [...new Set([...stop.stock.scrolls, anyScroll()])];
    }
    if (stop.kind === 'event') {
      // Each of them turns up once before any comes back.
      if (!run.events.length) run.events = Object.keys(EVENTS);
      const name = pick(run.events);
      run.events = run.events.filter(e => e !== name);
      show('event', name);
    } else if (stop.kind === 'treasure') treasure();
    else show(stop.kind);
    run.done.push(stop.id);
  }

  function treasure() {
    const gold = earn(15 + roll(15));
    say(`The chest holds ${gold} gold.`, 'good');
    const free = unknown();
    if (free.length) take(pick(free));
    else show('reward', 'Treasure', 'There are cards in the chest, too.', offer(choice(), { U: 2, R: 1 }), null, { U: 2, R: 1 });
  }

  /** The duel at this stop is won. */
  function won(life) {
    const { kind, id, foe } = here();
    run.done.push(id);
    run.you.life = Math.min(run.you.maxLife, Math.max(1, life));
    if (run.final) { finish(true); return; }
    const healed = kind === 'castle' ? 0 : heal(rules().afterWin + (owns('chalice') ? 4 : 0) + (owns('idol') ? 8 : 0));
    const [least, more] = rules().gold[kind];
    const gold = earn(least + roll(more + 1));
    const line = `You find ${gold} gold${healed ? ` and recover ${healed} life` : ''}.`;
    if (kind === 'castle') {
      run.defeated.push(colorOf());
      if (owns('heart')) toughen(4);
      show('reward', `${foe.name} falls`, line, offer(choice(), { R: 1 }), run.number < ACTS - 1 || rules().arzakon ? ['spoils', spoils(3)] : ['victory'], { R: 1 });
      return;
    }
    if (kind === 'lair') run.lairs++;
    else run.wins++;
    const free = unknown();
    if ((kind === 'lair' || foe.prize) && free.length) take(pick(free));
    if (owns('quill') || run.random() < rules().scrollChance) find(anyScroll());
    const rarities = kind === 'lair' ? { C: 3, U: 4, R: 3 } : RARITY_WEIGHTS;
    show('reward', 'Victory', line, offer(choice(), rarities), null, rarities);
  }

  // -- What the host sees --------------------------------------------------------

  const busy = () => Boolean(run.page || run.duel || run.over);

  function result() {
    const { you, news, duel, act, at, done, number, defeated } = run;
    run.news = [];
    const ways = busy() || !done.includes(at) ? [] : here().next;
    const spot = here();
    return JSON.stringify({
      time: 0, player: { x: spot.x + 0.5, y: spot.y + 0.5, dx: 1, dy: 0, moving: false },
      you: { ...you, name: run.name, deck: run.deck.length },
      ground: `Act ${number + 1} of ${ACTS}${run.level ? `, level ${run.level}` : ''}`, task: `The land of ${MAGE_NAMES[act.color]}\n${run.left === 1 ? 'The next defeat is the last' : `Defeats you can survive: ${run.left - 1}`}`,
      mages: run.order.map(color => ({ color, name: MAGE_NAMES[color], links: 0, defeated: defeated.includes(color) })),
      act: {
        level: run.level, number, color: act.color, width: act.terrain[0].length, height: act.terrain.length, terrain: act.terrain, at,
        stops: act.stops.map(({ id, x, y, kind, next, foe }) => ({
          id, x, y, kind, next, name: SIGHTS[kind]?.(foe) ?? act.name, foe: foe?.name ?? null, about: foe && !done.includes(id) ? `${ARCHETYPES[foe.deck].name}, ${lifeOf({ kind, foe })} life` : null, done: done.includes(id), open: ways.includes(id),
        })),
      },
      menu: busy() ? [] : [{ id: 'deck', label: 'Deck' }, ...(run.scrolls.length ? [{ id: 'scrolls', label: `Scrolls: ${run.scrolls.length}` }] : []), ...(run.relics.length ? [{ id: 'relics', label: 'Relics' }] : []), ...(run.level ? [{ id: 'levels', label: 'Ascension level', tucked: true }] : [])],
      news, window: open(), duel, over: run.over, cards: run.cards, relics: run.relics, scrolls: run.scrolls, score: run.over ? score() : null,
    });
  }
  const journey = () => JSON.stringify({ width: run.act.terrain[0].length, height: run.act.terrain.length, slice: 1, terrain: run.act.terrain, places: [], deck: run.deck, view: JSON.parse(result()) });

  return {
    /** For tests only. */
    current: () => run,

    /** Sets out: { seed, name, color, level, cards }. Returns the first land and view. */
    start(setupJson) {
      const { seed, name = '', color = 'R', level = 0, cards = 'CLASSIC' } = JSON.parse(setupJson);
      if (!COLOR_LAND[color] || !(level >= 0 && level <= LEVELS.length) || !CARD_SETS[cards]) throw new Error(`Unknown start: ${color}, ${level}, ${cards}`);
      const numbers = numbersAt(level);
      const life = DIFFICULTIES[BASE].startingLife + numbers.extraLife;
      const random = createSeededRandom(seed ^ 0x5bd1e995);
      run = {
        random, name: name.trim(), difficulty: BASE, level, cards, ruleset: CARD_SETS[cards].ruleset, you: { color, life: life - numbers.hurt, maxLife: life, gold: numbers.startGold }, second: null,
        deck: [], left: numbers.defeats, curse: null, final: false, relics: [], scrolls: [], events: [], forgotten: 0,
        number: 0, order: [], act: null, at: 0, done: [], defeated: [], lairs: 0, wins: 0,
        easy: false, page: null, duel: null, over: null, news: [],
      };
      run.deck = firstDeck(color);
      run.scrolls.push(pick(['fire', 'insight', 'healing']));
      const left = [...COLORS];
      while (left.length) run.order.push(...left.splice(roll(left.length), 1));
      if (numbers.curse) run.deck.push(run.curse = COLOR_LAND[pick(COLORS.filter(c => c !== color))]);
      land();
      show('gift', [pick(['life', 'gold', 'forget', 'scrolls', 'easy']), pick(['rare', `theme:${pick(Object.keys(themes()))}`]), pick(['relic', 'great'])]);
      return journey();
    },

    /** Everything about the run as text. The title screen reads parts of it, as of a campaign's (CampaignFile.cs). */
    save: () => JSON.stringify({ format: FORMAT, mode: 'ascent', state: { run: { ...run, random: run.random.state() } } }),

    resume(text) {
      const { format, mode, state } = JSON.parse(text);
      if (mode !== 'ascent' || format !== FORMAT) throw new Error(`Save format ${mode} ${format}, not ascent ${FORMAT}`);
      // Saves from before shops had two relics.
      for (const { stock } of state.run.act.stops) if (stock && !stock.relics) stock.relics = [stock.relic].filter(Boolean);
      const missing = state.run.deck.find(id => !CARDS.has(id));
      if (missing) throw new Error(`Unknown card: ${missing}`);
      run = { level: 0, cards: 'CLASSIC', second: null, curse: null, final: false, easy: false, ...state.run, random: createSeededRandom(state.run.random) };
      return journey();
    },

    /** Goes to one of the stops the paths lead to. */
    travel(id) {
      if (!busy() && here().next.includes(id)) {
        run.from = run.at;
        run.at = id;
        arrive(here());
      } else throw new Error(`There is no way to ${id} now.`);
      return result();
    },

    open(id) {
      if (busy()) return result();
      if (!['deck', 'relics', 'scrolls', 'levels'].includes(id)) throw new Error(`Nothing called ${id} can be opened now.`);
      show(id);
      return result();
    },

    choose(id) {
      const page = open();
      const offered = [...(page?.choices ?? []), ...(page?.cards ?? [])].find(c => c.id === id && !c.off && !c.fixed);
      if (!offered) throw new Error(`Nothing called ${id} can be chosen now.`);
      offered.do();
      return result();
    },

    /** The duel is over: { won, life }. One that broke down has no won, and takes the player back a step. */
    finishDuel(resultJson) {
      if (!run.duel) throw new Error('No duel was started.');
      const { won: victor, life } = JSON.parse(resultJson);
      run.duel = null;
      if (victor == null) { if (run.final) faceArzakon(); else run.at = run.from; }
      else if (victor) won(life);
      else if (--run.left > 0) {
        const name = run.final ? 'Arzakon' : here().foe.name;
        run.you.life = Math.ceil(run.you.maxLife / 2);
        if (!run.final) run.at = run.from;
        show('defeat', name);
      } else { run.you.life = 0; finish(false); }
      return result();
    },
  };
}
