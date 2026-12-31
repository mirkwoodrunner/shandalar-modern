// src/session/campaignPlaces.js
// What there is to do at a town, castle, ruin or dungeon, and what the player
// carries around: deck, relics, World Magics. Pages and outcomes are what campaign.js
// describes. docs/SYSTEMS.md, Sections 23 to 26 and 34.

import {
  CASTLE_MODIFIERS, CASTLE_NAMES, MAGE_BOSS_ARCHS, MAGE_NAMES, MAGE_TITLES,
  WORLD_MAGICS, dungeonRule,
} from '../engine/MapGenerator.js';
import { CARD_SETS } from '../data/cardSets.js';
import { isArt, isCre, isEnch, isInst, isLand } from '../engine/DuelCore.js';
import { CARDS, byChance } from './cardPool.js';
import { DRAIN, FOOD, TRUCE } from './campaignThreats.js';
import { LAND_CHANCE, basicOf, colorLine, isBasic, mixedLands } from './lands.js';
import { createSeededRandom } from './seededRandom.js';
import { EVENTS, GUESTS, THIEF, keeperOf, townLines } from './townFolk.js';

export const QUESTS = [
  { title: 'Trial by Combat', desc: 'Win 3 duels anywhere in Shandalar.', gold: 50, condition: { type: 'duel_wins', target: 3 } },
  { title: 'Into the Dark', desc: 'Clear a dungeon.', gold: 75, condition: { type: 'dungeons_cleared', target: 1 } },
  { title: 'Chart the Wilds', desc: 'See 60 new tiles.', gold: 40, condition: { type: 'tiles_revealed', target: 60 } },
  { title: 'Purge the Risen', desc: 'Defeat 5 monsters in the wilds.', card: 'swords_to_plowshares', condition: { type: 'monster_wins', target: 5 } },
  { title: 'Prove Your Power', desc: 'Defeat a mage in their castle.', card: 'wrath_of_god', condition: { type: 'mages_defeated', target: 1 } },
];

export const RELICS = {
  boots: { name: 'Magical Boots', desc: 'You walk faster.', from: 'G' },
  amulet: { name: 'Amulet of Life', desc: '5 more life.', from: 'B' },
  focus: { name: "Mage's Focus", desc: 'You start each duel with 1 more card.', from: 'R' },
  ward: { name: "Arzakon's Ward", desc: 'A mage needs 5 towns to win, not 3.', from: 'W' },
  stone: { name: 'Scrying Stone', desc: 'One free dungeon clue each time you visit a sage.', from: 'U' },
};

/** What a delivery pays where the web game would hand a mage another mana link. */
const FAVORS = {
  life: '1 permanent life',
  hold: 'a town freed from a mage',
  truce: `${TRUCE / 60} minutes without new attacks on towns`,
};

const LAIR = {
  W: 'Delenia rules with iron velvet. Her justice is merciless.',
  U: 'Xylos has watched for centuries, pulling strings like a puppeteer.',
  B: 'The stench of death precedes Mortis. Power is all he respects.',
  R: 'Karag does not strategize. He burns. He relishes your challenge.',
  G: 'Sylvara is ancient beyond reckoning. To fight her is to fight the land.',
};

/** Holy Ground is landwalk suppression (docs/SYSTEMS.md, Section 19). The map maker's text says something else. */
export const modifierOf = color => (color === 'W'
  ? { ...CASTLE_MODIFIERS.W, desc: 'Your creatures lose landwalk.' }
  : CASTLE_MODIFIERS[color]);

/** Copies of one card a deck may hold, unless the player knows the Tome of Enlightenment. */
export const COPIES = 4;

export const cardPrice = c => Math.round(((c.cmc || 1) * 8 + (c.rarity === 'R' ? 32 : c.rarity === 'U' ? 12 : 0)) * (c.veryRare ? 1.5 : 1));
export const sellPrice = c => Math.max(1, Math.round(cardPrice(c) * 0.4));

/** What a card shop takes for a card of the next rarity. */
/** How many amulets of its color a town takes for a rare card. */
const AMULETS = 3;
/** The decks a player can keep. */
const DECKS = 3;
const TRADES = { commons: { count: 3, from: 'C', to: 'U' }, uncommons: { count: 5, from: 'U', to: 'R' } };
const RARITIES = { C: 'common', U: 'uncommon', R: 'rare' };

/** What a guest at an inn plays for, in gold. */
export const BETS = [10, 20, 30];
/** How long until a town has sold cards again, in seconds on the road. */
export const RESTOCK = 300;
/** How many rares the black market offers, and how much more than a card shop it asks. */
/** power: what one of the Power Nine costs there, or another set's treasures. Their mana costs would make them nearly free. */
export const MARKET = { cards: 20, price: 3, power: 500 };
/** How much cheaper a card shop sells cards of its land's color, and how much more it pays for them. */
export const SPECIAL = 0.2;
const COLOR_OF = { PLAINS: 'W', ISLAND: 'U', SWAMP: 'B', MOUNTAIN: 'R', FOREST: 'G' };
const COLOR_NAMES = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
/** The color a town deals in, from the land it lies in. */
export const specialtyOf = tile => COLOR_OF[tile.terrain.id];
/** What something is going on costs or pays: how likely, for how many seconds a town stays as it is, and the rest. */
export const EVENT = { chance: 0.2, lasts: 120, cards: 2, stolen: 15 };

const cap = text => text[0].toUpperCase() + text.slice(1);
const relicOf = color => Object.keys(RELICS).find(id => RELICS[id].from === color);

const byCost = (a, b) => (isLand(a) - isLand(b)) || (a.cmc - b.cmc) || a.name.localeCompare(b.name);
/** Different cards among these ids, cheapest first, with how many there are of each. */
export function stacks(ids) {
  const count = {};
  for (const id of ids) count[id] = (count[id] ?? 0) + 1;
  return Object.entries(count).map(([id, copies]) => ({ card: CARDS.get(id), copies })).sort((a, b) => byCost(a.card, b.card));
}
/**
 * What a host needs to search, filter and sort cards itself. A card of several colors has all of them, a land has
 * those of its mana, and C stands for none. The kinds are what players sort by, so an artifact creature is a creature.
 */
export const aboutOf = card => ({
  name: card.name,
  colors: (isLand(card) ? (card.produces ?? []).join('') : card.color) || 'C',
  kind: isLand(card) ? 'land' : isCre(card) ? 'creature' : isArt(card) ? 'artifact' : isEnch(card) ? 'enchantment' : isInst(card) ? 'instant' : 'sorcery',
  cost: card.cmc ?? 0,
  text: [card.type, card.subtype, card.text].filter(Boolean).join(' '),
});
const WINDS = ['east', 'southeast', 'south', 'southwest', 'west', 'northwest', 'north', 'northeast'];
/** How far one tile is from another, and which way. */
function wayTo(from, to) {
  const [dx, dy] = [to.x - from.x, to.y - from.y];
  const tiles = Math.round(Math.hypot(dx, dy));
  return `${tiles} ${tiles === 1 ? 'tile' : 'tiles'} to the ${WINDS[(Math.round(Math.atan2(dy, dx) / (Math.PI / 4)) + 8) % 8]}`;
}
const without = (ids, id) => ids.filter((_, i) => i !== ids.indexOf(id));

export function createPlaces(campaign, threats) {
  const { world, roll, pick, say, has, owns, show, close, tilesOf, changed, pool, ofRarity, collect, challenge, draw, drawAt, lair, fight, progress } = campaign;
  const run = () => campaign.run;
  const you = () => campaign.run.you;

  const back = (...page) => ({ id: 'back', label: 'Back', tone: 'leave', do: () => show(...page) });
  const leave = (label = 'Leave') => ({ id: 'leave', label, tone: 'leave', do: close });
  const spend = gold => { you().gold -= gold; };

  // -- Towns ---------------------------------------------------------------------

  /** What is going on in a town. Nobody celebrates under a mage. */
  const happening = tile => (tile.manaLink ? null : tile.townData.event ?? null);
  /** The land for two colors that its card shop has now, if it has one. */
  const landIn = tile => (tile.manaLink ? null : tile.townData.mixed ?? null);

  /** For hosts that show the town itself: which one it is, and who the player is talking to, if anybody. */
  const scene = (tile, service, visitor) => ({
    name: tile.townData.name, land: tile.terrain.id, held: tile.manaLink ?? undefined, event: happening(tile)?.kind, keeper: (service && keeperOf(tile, service)) ?? undefined, guest: visitor,
  });
  /** What the keeper says, as the first line of their window. */
  const greeting = (tile, service) => { const { who, says } = keeperOf(tile, service); return `${who.split(',')[0]}: "${says}"`; };

  /** What has been bought here since the shops were last filled. Basic lands don't run out. */
  const soldIn = tile => (world.current().time < (tile.townData.restock ?? 0) ? tile.townData.sold : []);
  function sold(tile, card) {
    const { townData: data } = tile;
    if (isBasic(card.id)) return;
    if (!(world.current().time < (data.restock ?? 0))) {
      data.sold = [];
      data.restock = world.current().time + RESTOCK;
      data.restocks = (data.restocks ?? 0) + 1;
    }
    data.sold.push(card.id);
  }

  /** Everything this town sells, with the prices. */
  function shelf(tile) {
    const { stock, name } = tile.townData;
    // The player may have stopped playing for ante since the town was stocked.
    const goods = stock.filter(c => c.color !== tile.manaLink && (run().ante || !c.anteOnly));
    if (has('haggler_coin')) {
      const seed = [...name].reduce((sum, ch) => sum + ch.charCodeAt(0), 0);
      for (const offset of [0, 1]) goods.push(pool()[(seed * 31 + offset * 17) % pool().length]);
    }
    // Every shop has the basic land of its own land, and now and then one for two colors.
    if (specialtyOf(tile) !== tile.manaLink) goods.push(basicOf(specialtyOf(tile)));
    if (landIn(tile)) goods.push(landIn(tile));
    if (happening(tile)?.kind === 'market') goods.push(...tile.townData.event.cards.filter(c => run().ante || !c.anteOnly));
    return [...new Set(goods)];
  }

  /** A shop deals in the color of its land, and only in cards of that color alone. */
  const special = (tile, card) => card.color === specialtyOf(tile);
  const priceIn = tile => card => Math.round(cardPrice(card) * (special(tile, card) ? 1 - SPECIAL : 1));
  const paysIn = tile => card => (special(tile, card) ? Math.max(1, Math.round(cardPrice(card) * 0.4 * (1 + SPECIAL))) : sellPrice(card));
  const deals = tile => COLOR_NAMES[specialtyOf(tile)];

  const wares = (tile, cards, price) => cards.map((card, i) => {
    const gone = soldIn(tile).includes(card.id);
    return {
      id: `buy${i}`, card: card.id, label: gone ? 'Sold out' : `${price(card)} gold`, off: gone || you().gold < price(card),
      do() {
        spend(price(card));
        sold(tile, card);
        collect(card, `${card.name} is yours for ${price(card)} gold.`);
      },
    };
  });

  /** What can be given for a better card. Lands were bought for a deck, so nobody takes them. */
  const tradable = id => run().binder.filter(card => CARDS.get(card).rarity === TRADES[id].from && !isLand(CARDS.get(card)));

  /** The player picks what they give. given: the ids so far. */
  const trade = (tile, id, given) => {
    const { count, from, to } = TRADES[id];
    const left = given.reduce(without, tradable(id));
    const wares = (cards, group, side, off, next) => stacks(cards).map(({ card, copies }) => ({
      id: `${side}:${card.id}`, card: card.id, copies, group, off, about: aboutOf(card), do: () => show('trade', tile, id, next(card.id)),
    }));
    return {
      kind: 'trade', title: `${count} ${RARITIES[from]}s for ${to === 'U' ? 'an' : 'a'} ${RARITIES[to]}`, town: scene(tile, 'shop'),
      lines: [`Pick ${count} cards to give away. You have picked ${given.length}. Which ${RARITIES[to]} you get is a surprise.`],
      cards: [
        ...wares(given, 'You give', 'out', false, card => without(given, card)),
        ...wares(left, 'Your collection', 'in', given.length >= count, card => [...given, card]),
      ],
      choices: [
        { id: 'trade', label: 'Trade', off: given.length < count, do() {
          run().binder = given.reduce(without, run().binder);
          collect(pick(ofRarity(to)));
          show('shop', tile);
        } },
        back('shop', tile),
      ],
    };
  };

  const amulets = color => (color === 'R' ? you().redAmulets : you().amulets?.[color] ?? 0);
  const spendAmulets = (color, count) => {
    if (color === 'R') you().redAmulets -= count;
    else you().amulets[color] -= count;
  };

  /** The rare card this town gives for amulets of its color. Another one after each trade. */
  function prize(tile) {
    const color = specialtyOf(tile);
    const rares = ofRarity('R').filter(c => c.color === color && !isLand(c));
    const random = createSeededRandom((tile.x * 7919) ^ (tile.y * 104729) ^ Math.imul(tile.townData.traded ?? 0, 0x9e3779b1));
    return rares[Math.floor(random() * rares.length)];
  }

  /** The offer of it, as a card among the wares. */
  function forAmulets(tile) {
    const [color, card] = [specialtyOf(tile), prize(tile)];
    if (!card) return [];
    const [name, held] = [COLOR_NAMES[color], amulets(color)];
    return [{
      id: 'amulet', card: card.id, label: `${AMULETS} ${name} amulets`, off: held < AMULETS,
      group: `For ${AMULETS} ${name} amulets. You have ${held}.`,
      do() {
        spendAmulets(color, AMULETS);
        tile.townData.traded = (tile.townData.traded ?? 0) + 1;
        collect(card, `${card.name} is yours for ${AMULETS} ${name} amulets.`);
      },
    }];
  }

  const shop = tile => {
    const swap = (id, label) => ({ id, label, off: tradable(id).length < TRADES[id].count, do: () => show('trade', tile, id, []) });
    return {
      kind: 'shop', title: `${tile.townData.name}, card shop`, town: scene(tile, 'shop'),
      lines: [greeting(tile, 'shop'), `You have ${you().gold} gold. ${cap(deals(tile))} cards cost ${SPECIAL * 100}% less here.`,
        'One of each card is for sale, except basic lands. The shop restocks after a while.'],
      cards: [...wares(tile, shelf(tile), priceIn(tile)), ...forAmulets(tile)],
      choices: [
        swap('commons', 'Trade 3 commons for an uncommon'),
        swap('uncommons', 'Trade 5 uncommons for a rare'),
        back('town', tile),
      ],
    };
  };

  /** Rares the card shop doesn't have, to choose from. Others after each restock. */
  function contraband(tile) {
    const restocks = (tile.townData.restocks ?? 0) - (soldIn(tile).length ? 1 : 0);
    const random = createSeededRandom((tile.x * 92821) ^ (tile.y * 68917) ^ Math.imul(restocks + 1, 0x9e3779b1));
    const stocked = new Set(tile.townData.stock.map(c => c.id));
    const rares = ofRarity('R').filter(c => !stocked.has(c.id) && c.color !== tile.manaLink);
    const picked = [];
    while (picked.length < MARKET.cards && rares.length) {
      const [card] = rares.splice(Math.floor(random() * rares.length), 1);
      if (!picked.includes(card)) picked.push(card);
    }
    return picked.sort(byCost);
  }

  const market = tile => {
    const price = card => (CARD_SETS[run().cards].treasures.cards.includes(card.id) ? MARKET.power : Math.round(cardPrice(card) * MARKET.price));
    return {
      kind: 'shop', title: `${tile.townData.name}, black market`, town: scene(tile, 'market'),
      lines: [greeting(tile, 'market'), `You have ${you().gold} gold. Rares the card shop doesn't have, at ${MARKET.price} times the price.`],
      cards: wares(tile, contraband(tile), price), choices: [back('town', tile)],
    };
  };

  const sell = tile => ({
    kind: 'sell', title: 'Sell cards', town: scene(tile, 'sell'),
    lines: [greeting(tile, 'sell'), run().binder.length ? `You have ${you().gold} gold. Only cards outside your deck are for sale. ${cap(deals(tile))} cards sell for ${SPECIAL * 100}% more here.` : 'Every card you own is in your deck.'],
    cards: stacks(run().binder).map(({ card, copies }) => ({
      id: card.id, card: card.id, copies, label: `${paysIn(tile)(card)} gold`, about: aboutOf(card),
      do() {
        run().binder = without(run().binder, card.id);
        you().gold += paysIn(tile)(card);
        say(`Sold ${card.name} for ${paysIn(tile)(card)} gold.`);
      },
    })),
    choices: [back('town', tile)],
  });

  // -- The inn ---------------------------------------------------------------------

  /** What a night costs. */
  function night(tile) {
    if (happening(tile)?.kind === 'feast') return 0;
    return Math.ceil(Math.max(0, you().maxLife - you().life) * 3 * (tile.manaLink ? 1.5 : 1));
  }

  /** Something the innkeeper has heard. Dungeons are the sage's business. */
  function rumor(tile) {
    const { opened } = world.current();
    const places = ['TOWN', 'RUIN', 'CASTLE'].map(kind => tilesOf(kind).filter(t => !opened.has(t) && !t.castleData?.defeated && !t.ruinData?.looted));
    const next = threats.next();
    const known = [
      ...places.filter(list => list.length).map(list => () => {
        const place = pick(list);
        world.chart(place);
        changed(place);
        return `${cap(world.placeOn(place).name)} lies ${wayTo(tile, place)}. It is on your map now.`;
      }),
      ...(next ? [() => `${MAGE_NAMES[next.color]} is arming. If a town is attacked next, look to them, in about ${Math.max(10, Math.round(next.seconds / 10) * 10)} seconds on the road.`] : []),
    ];
    return known.length ? pick(known)() : 'Nothing new on the road. For once.';
  }

  const inn = (tile, heard) => {
    const { life, maxLife, gold } = you();
    const [tired, cost] = [life < maxLife, night(tile)];
    const { guest: visitor } = tile.townData;
    return {
      kind: 'inn', title: `${tile.townData.name}, inn`, town: scene(tile, 'inn'),
      lines: [
        heard ? `${keeperOf(tile, 'inn').who.split(',')[0]}: "${heard}"` : greeting(tile, 'inn'),
        ...(visitor ? [`A guest looks for somebody to play: ${GUESTS[visitor.who].name}.`] : []),
        `You have ${gold} gold and ${life} of ${maxLife} life. Whoever stays the night hears what is new.`,
      ],
      choices: [
        { id: 'rest', label: !tired ? 'You are rested' : cost ? `Rest, ${cost} gold` : 'Rest, free tonight', off: !tired || gold < cost, do() {
          spend(cost);
          you().life = maxLife;
          say(`You sleep well. ${maxLife} life.`, 'good');
          const news = rumor(tile);
          say(news);
          show('inn', tile, news);
        } },
        ...(visitor ? [{ id: 'guest', label: `Sit down with the ${GUESTS[visitor.who].name}`, do: () => show('guest', tile) }] : []),
        back('town', tile),
      ],
    };
  };

  /** A friendly game: both sides start fresh, and only gold changes hands. */
  const guest = tile => {
    const { name, color, says } = GUESTS[tile.townData.guest.who];
    const { deck, level, tier } = drawAt(color, `${name}|${tile.x},${tile.y}`);
    const foe = { deck, name, color, level, tier, life: campaign.lifeOfLevel(level), ownLife: you().maxLife, ante: false, field: 'INN' };
    return {
      kind: 'guest', title: name, color, town: scene(tile, 'inn', name),
      lines: [
        `"${says}"`,
        `The winner takes the other's bet. You play with ${foe.ownLife} life against ${foe.life}, and afterwards you have as much as before.`,
        `They play only once.${campaign.deckFor(foe).length < run().deck.length ? ' Your ante cards stay out of your deck.' : ''}`,
        `You have ${you().gold} gold.`,
      ],
      choices: [
        ...BETS.map(bet => ({ id: `bet${bet}`, label: `Bet ${bet} gold`, tone: 'fight', off: you().gold < bet, do: () => fight(foe, ['guest', tile, bet, you().life]) })),
        back('inn', tile),
      ],
    };
  };

  /** Somebody has taken the player's gold. They can be caught. */
  const thief = tile => {
    const { gold } = tile.townData.event;
    const drawn = drawAt('R', `${THIEF}|${tile.x},${tile.y}`);
    const foe = { ...drawn, name: THIEF, life: campaign.lifeOfLevel(drawn.level), ante: false };
    return {
      kind: 'thief', title: 'Stop, thief!', color: 'R',
      lines: [
        EVENTS.thief.replace('%s', gold),
        `You see who it was. You have ${you().life} life. They have ${foe.life}.`,
        `If you win, the gold is yours again.${campaign.deckFor(foe).length < run().deck.length ? ' Your ante cards stay out of your deck.' : ''}`,
      ],
      choices: [
        { id: 'chase', label: 'Give chase', tone: 'fight', do: () => fight(foe, ['thief', tile]) },
        { id: 'forget', label: 'Let them go', tone: 'leave', do() { tile.townData.event = null; show('town', tile); } },
      ],
    };
  };

  /** Now and then something is going on. A town stays as it is for a while, so it does not help to come back at once. */
  function look(tile) {
    const { townData: data } = tile;
    const { time } = world.current();
    if (tile.manaLink || time < (data.settled ?? 0)) return;
    data.settled = time + EVENT.lasts;
    data.event = null;
    // Drawn on the side, so that the rest of the journey stays as its seed has it.
    const aside = createSeededRandom(run().random.state() ^ 0x3c6ef372);
    const lands = mixedLands(run().cards, specialtyOf(tile));
    data.mixed = aside() < LAND_CHANCE.shop ? lands[Math.floor(aside() * lands.length)] : null;
    if (campaign.run.random() >= EVENT.chance) return;
    const kind = pick(['market', 'feast', ...(you().gold >= EVENT.stolen ? ['thief'] : [])]);
    data.event = { kind };
    if (kind === 'market') data.event.cards = Array.from({ length: EVENT.cards }, () => pick(byChance(pool())));
    if (kind === 'thief') {
      data.event.gold = EVENT.stolen;
      spend(EVENT.stolen);
    }
    say(kind === 'thief' ? `A thief takes ${EVENT.stolen} gold from you.` : EVENTS[kind], kind === 'thief' ? 'bad' : 'good');
  }

  const gems = tile => {
    const deal = (id, cost, label, act) => ({ id, label: `${label}, ${cost} gems`, off: you().gems < cost, do() { you().gems -= cost; act(); } });
    return {
      kind: 'gems', title: 'Gem trader', town: scene(tile, 'gems'), lines: [greeting(tile, 'gems'), `You have ${you().gems} gems. Dungeons hold more.`],
      choices: [
        deal('rare', 3, 'A rare card', () => collect(pick(ofRarity('R')))),
        deal('life', 5, '5 more life', () => { you().maxLife += 5; you().life += 5; }),
        deal('heal', 2, 'Heal fully', () => { you().life = Math.max(you().life, you().maxLife); }),
        back('town', tile),
      ],
    };
  };

  /** The player gets a World Magic they don't have yet, if one is left. `how` starts the news of it. */
  function learn(how) {
    const unknown = WORLD_MAGICS.filter(m => !has(m.id));
    if (!unknown.length) return;
    const learned = pick(unknown);
    run().magics.push(learned.id);
    say(`${how} ${learned.name}. ${describe(learned)}`, 'good');
  }

  const sage = tile => {
    const free = owns('stone') && !tile.townData.asked;
    const price = free ? 0 : 25;
    const unknown = WORLD_MAGICS.filter(m => !has(m.id));
    const hidden = tilesOf('DUNGEON').some(t => !t.dungeonData.clued);
    return {
      kind: 'sage', title: 'Sage', town: scene(tile, 'sage'), lines: [greeting(tile, 'sage'), 'The sage knows where dungeons lie, and teaches World Magics.', `You have ${you().gold} gold.`],
      choices: [
        { id: 'clue', label: `Dungeon clue, ${free ? 'free' : '25 gold'}`, off: !hidden || you().gold < price, do() {
          spend(price);
          tile.townData.asked = true;
          campaign.reveal(campaign.clue());
        } },
        { id: 'magic', label: 'World Magic, 150 gold', off: !unknown.length || you().gold < 150, do() {
          spend(150);
          learn('You learn');
        } },
        back('town', tile),
      ],
    };
  };

  /** The quests of the guild halls, with prizes from this campaign's cards. */
  const quests = () => QUESTS.map(q => (q.card ? { ...q, card: CARD_SETS[run().cards].instead?.[q.card] ?? q.card } : q));

  const townNamed = name => tilesOf('TOWN').find(t => t.townData.name === name);

  const guild = tile => {
    const { quest, delivery } = run();
    const { offer, errand } = tile.townData;
    const pays = q => (q.gold ? `${q.gold} gold` : CARDS.get(q.card).name);
    const lines = [];
    const choices = [];
    if (quest) {
      const done = quest.count >= quest.condition.target;
      const unlinked = !townNamed(quest.from)?.townData.linked;
      lines.push(`${quest.title}. ${quest.desc} ${quest.count} of ${quest.condition.target}. Pays ${pays(quest)}.`,
        ...(quest.from && unlinked ? [`${quest.from} will then link its mana to you.`] : []));
      choices.push(done
        ? { id: 'claim', label: `Claim ${pays(quest)}`, do() {
          run().quest = null;
          // The hall that gave it has no more work. Older saves don't say which that was.
          const giver = [tile, ...tilesOf('TOWN')].find(t => t.townData.offer?.title === quest.title && (!quest.from || t.townData.name === quest.from));
          if (giver) giver.townData.offer = null;
          if (quest.gold) { you().gold += quest.gold; say(`The guild pays ${quest.gold} gold.`, 'good'); } else collect(CARDS.get(quest.card));
          const home = townNamed(quest.from);
          if (home) threats.link(home);
        } }
        : { id: 'abandon', label: 'Give up the quest', do() { run().quest = null; } });
    } else if (offer) {
      lines.push(`${offer.title}. ${offer.desc} Pays ${pays(offer)}.`,
        ...(tile.townData.linked ? [] : ['Done, it links this town\'s mana to you, for 1 more life.']));
      choices.push({ id: 'accept', label: 'Take the quest', do() { run().quest = { ...offer, from: tile.townData.name, count: 0 }; } });
    }
    if (delivery) lines.push(`You are bringing ${delivery.item} to ${delivery.destTownName}.`);
    else if (errand && !errand.accepted) {
      const reward = errand.card ? CARDS.get(errand.card).name : FAVORS[errand.rewardType] ?? `${errand.rewardGold} gold`;
      const goal = townNamed(errand.destTownName);
      lines.push(`${errand.desc} Pays ${reward}.`, `${errand.destTownName} is ${wayTo(tile, goal)}.`,
        ...(tile.townData.linked ? [] : ['Delivered, it links this town\'s mana to you, for 1 more life.']));
      choices.push({ id: 'deliver', label: 'Take the delivery', do() {
        errand.accepted = true;
        errand.from = tile.townData.name;
        run().delivery = errand;
        if (!world.current().opened.has(goal)) world.chart(goal);
      } });
    }
    return { kind: 'guild', title: 'Guild hall', town: scene(tile, 'guild'), lines: [greeting(tile, 'guild'), ...(lines.length ? lines : ['No work today.'])], choices: [...choices, back('town', tile)] };
  };

  function deliver() {
    const { item, rewardType, rewardGold, card, from } = run().delivery;
    run().delivery = null;
    say(`You deliver ${item}.`, 'good');
    if (rewardType === 'gold') { you().gold += rewardGold; say(`You are paid ${rewardGold} gold.`, 'good'); }
    if (card) collect(CARDS.get(card));
    if (rewardType === 'truce') threats.truce();
    // With no town to free, the favor is worth a life instead.
    if (rewardType === 'life' || (rewardType === 'hold' && !threats.loosen())) {
      you().maxLife++;
      you().life++;
      say('You have 1 more life for good.', 'good');
    }
    // A delivery taken on before towns could link doesn't say where from.
    const home = townNamed(from);
    if (home) threats.link(home);
  }

  /** A mage's minion plays as somebody of the mix does, in the mage's color. */
  const minion = (tile, color, name) => ({ ...drawAt(color, `${name}|${tile.x},${tile.y}`), name });

  const town = tile => {
    const { townData: data, manaLink: held } = tile;
    const { life, maxLife, gold } = you();
    return {
      kind: 'town', title: data.name, color: held ?? undefined, town: scene(tile),
      lines: [
        ...townLines(tile),
        ...(held ? [`${MAGE_NAMES[held]} controls this town. Prices are up and wares are missing.`] : []),
        ...(data.linked && !held ? ['Its mana is linked to you: 1 more life.'] : []),
        ...(EVENTS[happening(tile)?.kind] ? [EVENTS[happening(tile).kind]] : []),
        ...(landIn(tile) ? [`The card shop has a land for more than one color: ${landIn(tile).name}.`] : []),
        `You have ${gold} gold and ${life} of ${maxLife} life.${run().food ? ` You carry ${you().rations} rations.` : ''}`,
      ],
      choices: [
        ...(held ? [{ id: 'reclaim', label: `Fight ${MAGE_NAMES[held]}'s minion`, tone: 'fight', do: () => challenge(
          minion(tile, held, `${MAGE_NAMES[held]}'s minion`), ['reclaim', tile], []) }] : []),
        { id: 'shop', label: 'Card shop', do: () => show('shop', tile) },
        { id: 'sell', label: 'Sell cards', do: () => show('sell', tile) },
        ...(run().food ? [{
          id: 'food', label: `Buy ${FOOD.pack} rations, ${FOOD.gold} gold`, off: gold < FOOD.gold || you().rations + FOOD.pack > FOOD.most,
          do() {
            you().gold -= FOOD.gold;
            you().rations += FOOD.pack;
            say(`You buy food. ${you().rations} rations.`, 'good');
          },
        }] : []),
        { id: 'inn', label: data.guest ? 'Inn, a guest wants to play' : 'Inn', do: () => show('inn', tile) },
        ...(data.hasSage && !held ? [{ id: 'sage', label: 'Sage', do: () => show('sage', tile) }] : []),
        ...(data.hasBlackMarket ? [{ id: 'market', label: 'Black market', do: () => show('market', tile) }] : []),
        ...(you().gems ? [{ id: 'gems', label: 'Gem trader', do: () => show('gems', tile) }] : []),
        ...(data.offer || data.errand || run().quest ? [{ id: 'guild', label: 'Guild hall', do: () => show('guild', tile) }] : []),
        deckFrom('town', tile),
        leave(),
      ].map(choice => ({ ...choice, keeper: keeperOf(tile, choice.id) ?? undefined })),
    };
  };

  /** The way to the deck from a page, which leads back there. */
  const deckFrom = (...page) => ({ id: 'deck', label: 'Your deck', do: () => show('deck', ...page) });

  const conquered = tile => {
    const mage = MAGE_NAMES[tile.manaLink];
    return {
      kind: 'conquered', title: tile.townData.name, color: tile.manaLink, town: scene(tile),
      lines: [townLines(tile)[1], `${mage}'s garrison holds the town by force. Nobody dares to trade with you.`],
      choices: [
        { id: 'liberate', label: 'Liberate the town', tone: 'fight', do: () => challenge(
          { ...minion(tile, tile.manaLink, `${mage}'s Garrison`), ante: false }, ['liberate', tile]) },
        deckFrom('conquered', tile),
        leave(),
      ],
    };
  };

  /** The player gets a relic they don't have yet. */
  function take(relic) {
    run().relics.push(relic);
    if (relic === 'amulet') { you().maxLife += 5; you().life += 5; }
  }

  // -- What the duels change -----------------------------------------------------

  const outcomes = {
    reclaim(won, tile) {
      const { name } = tile.townData;
      if (!won) { say(`${name} stays under ${MAGE_NAMES[tile.manaLink]}'s control.`, 'bad'); return; }
      threats.beaten(tile.manaLink);
      threats.free(tile);
      run().saved++;
      say(`${name} is free.`, 'good');
    },
    liberate(won, tile) {
      const { name } = tile.townData;
      if (!won) { say(`Driven back. ${name} stays occupied.`, 'bad'); return; }
      threats.beaten(tile.manaLink);
      threats.free(tile);
      run().saved++;
      say(`${name} is free. The people cheer.`, 'good');
    },
    /** The player's life is what it was before the game. */
    guest(won, tile, bet, life) {
      const { name } = GUESTS[tile.townData.guest.who];
      tile.townData.guest = null;
      you().life = life;
      you().gold += won ? bet : -bet;
      say(won ? `You win ${bet} gold from the ${name}.` : `The ${name} wins ${bet} gold from you.`, won ? 'good' : 'bad');
      show('inn', tile);
    },
    thief(won, tile) {
      const { gold } = tile.townData.event;
      tile.townData.event = null;
      if (won) you().gold += gold;
      say(won ? `You have your ${gold} gold back.` : 'The thief gets away.', won ? 'good' : 'bad');
      show('town', tile);
    },
    defend(won, tile) {
      const attack = threats.on(tile);
      threats.end(attack);
      if (won) {
        run().saved++;
        say(`${tile.townData.name} is safe.`, 'good');
        threats.beaten(attack.color);
        show('town', tile);
        return;
      }
      threats.seize(tile, attack.color, false);
      if (!threats.lost()) say(`${MAGE_NAMES[attack.color]} drives you out.`, 'bad');
    },
    /** The attackers were paid to go away. */
    callOff(_, tile) { threats.end(threats.on(tile)); },
    siege(won, tile) {
      const { color } = tile.castleData;
      if (!won) { say(`${MAGE_NAMES[color]} drives you back.`, 'bad'); return; }
      tile.castleData.defeated = true;
      run().defeated.push(color);
      threats.disband(color);
      changed(tile);
      progress('mages_defeated');
      const relic = relicOf(color);
      const known = owns(relic);
      if (!known) take(relic);
      if (color === 'R') you().redAmulets += 3;
      show('victory', color, known);
    },
    arzakon(won) {
      if (won) campaign.finish(true, 'Shandalar is free', 'Arzakon is defeated.');
      else say('Arzakon repels you. Gather your strength and return.', 'bad');
    },
    guardian(won, tile) {
      if (!won) { say('The guardian drives you back.', 'bad'); return; }
      tile.ruinData.hasGuardian = false;
      show('ruin', tile);
    },
    descend(won, id) {
      const { dungeon: at } = run();
      // A save from before dungeons could be walked has a duel in none.
      if (!at) return;
      if (!won) {
        run().dungeon = null;
        say(`You are thrown out of ${at.name}.`, 'bad');
        return;
      }
      campaign.dungeon.remove(id);
      const gold = 5 + roll(15);
      you().gold += gold;
      say(`Victory. You find ${gold} gold.`, 'good');
      if (!at.foes.length) say('The last enemy falls. The hoard is yours when you climb out.', 'good');
    },
  };

  // -- Castles, ruins and dungeons -----------------------------------------------

  const castle = tile => {
    const { color } = tile.castleData;
    const drained = campaign.bossLife() - threats.mageLife(color);
    return {
      kind: 'castle', title: CASTLE_NAMES[color], color,
      lines: [`${MAGE_NAMES[color]}, ${MAGE_TITLES[color]}`, LAIR[color],
        drained ? `The creatures you have beaten cost them ${drained} life. They have ${threats.mageLife(color)}.`
          : `Each of their creatures you beat costs them ${DRAIN} life.`],
      choices: [{ id: 'challenge', label: `Challenge ${MAGE_NAMES[color]}`, tone: 'fight', do: () => siege(tile) }, leave()],
    };
  };

  function siege(tile) {
    const { color } = tile.castleData;
    lair(tile);
    challenge(
      { deck: MAGE_BOSS_ARCHS[color], name: MAGE_NAMES[color], flavor: MAGE_TITLES[color], color, life: threats.mageLife(color), mod: modifierOf(color) },
      ['siege', tile]);
  }

  const victory = (color, known) => {
    const relic = RELICS[relicOf(color)];
    return {
      kind: 'victory', title: `${MAGE_NAMES[color]} is defeated`, color,
      lines: [
        known ? `You already carry ${relic.name}.` : `You take ${relic.name}. ${relic.desc}`,
        ...(color === 'R' ? ['You find 3 red amulets.'] : []),
        campaign.alive().length ? `${campaign.alive().length} mages remain.` : 'All five mages are gone. Arzakon himself is coming.',
      ],
      choices: [campaign.alive().length ? leave('Carry on') : { id: 'arzakon', label: 'Carry on', do: () => show('arzakon') }],
    };
  };

  const arzakon = () => ({
    kind: 'arzakon', title: 'Arzakon', lines: ['Arzakon commands all five colors. The final battle for Shandalar begins when you are ready.', 'You fight him with 20 life, however hurt you are.'],
    choices: [
      { id: 'challenge', label: 'Face Arzakon', tone: 'fight', do: () => challenge(
        { deck: 'FIVE_COLOR_BOMB', name: 'Arzakon', flavor: 'The final battle for Shandalar.', life: campaign.bossLife(), ownLife: 20, ante: false, field: 'CASTLE' },
        ['arzakon']) },
      leave('Not yet'),
    ],
  });

  /** What a ruin holds, by how far out it lies: how much more gold, and which cards, each as often as it is listed. */
  const FINDS = [
    { gold: 1, rarity: { C: 3, U: 2, R: 1 } },
    { gold: 2, rarity: { U: 2, R: 1 } },
    { gold: 4, rarity: { R: 1 }, gems: 1 },
  ];
  const FAR = ['', 'This is far from the trodden roads.', 'Few have ever come this far out. Whatever lies here is worth having.'];

  const ruin = tile => {
    const { ruinData: data } = tile;
    const out = world.ring(tile);
    return {
      kind: 'ruin', title: data.name,
      lines: [data.hasGuardian ? 'Something still guards these stones.' : 'Dust, broken stone, and something that glitters.', FAR[out]].filter(Boolean),
      choices: [
        data.hasGuardian
          ? { id: 'guardian', label: 'Fight the guardian', tone: 'fight', do() {
            challenge({ ...draw(), name: `${data.name} Guardian`, ante: false }, ['guardian', tile], []);
          } }
          : { id: 'search', label: 'Search the ruins', do() {
            data.looted = true;
            changed(tile);
            const { gold: times, rarity, gems = 0 } = FINDS[out];
            const gold = (5 + roll(11)) * times;
            you().gold += gold;
            you().gems += gems;
            say(`You find ${gold} gold${gems ? ' and a gem' : ''}.`, 'good');
            collect(pick(byChance(pool()).flatMap(c => Array(rarity[c.rarity] ?? 0).fill(c))));
            close();
          } },
        leave(),
      ],
    };
  };

  const dungeon = (tile, rule = dungeonRule(tile.dungeonData.mod)) => ({
    kind: 'dungeon', title: tile.dungeonData.name,
    lines: [
      'A place of shadow and terrible power.', 'Your life carries over from duel to duel, and there is nowhere to rest.',
      ...(world.ring(tile) ? [FAR[world.ring(tile)]] : []),
      ...(rule ? [`${rule.name}. ${rule.desc}`] : []),
    ],
    choices: [
      { id: 'enter', label: 'Enter', tone: 'fight', do() { close(); lair(tile); campaign.dungeon.enter(tile); } },
      leave(),
    ],
  });

  /** The player has come to a chest or a staircase. True if that opened a page. */
  /** What a fortune spot can do, the good ones listed twice. boon: held for the next duel in this dungeon. */
  const good = [
    { life: 3, text: 'Warmth runs through you. 3 more life.' },
    { boon: { hand: 1 }, text: 'Your mind is clear. You start your next duel here with 1 more card.' },
    { boon: { foeLife: -4 }, text: 'A curse finds your next foe here. They have 4 less life.' },
  ];
  const FORTUNES = [...good, ...good,
    { life: -3, text: 'The floor bites. You lose 3 life.' },
    { boon: { hand: -1 }, text: 'Your thoughts blur. You start your next duel here with 1 card less.' },
    { boon: { foeLife: 4 }, text: 'Something strengthens your next foe here. They have 4 more life.' },
  ];

  function fortune(thing) {
    thing.open = true;
    const { life = 0, boon, text } = pick(FORTUNES);
    you().life = Math.max(1, you().life + life);
    if (boon) {
      const held = (run().dungeon.boon ??= { hand: 0, foeLife: 0 });
      for (const [what, by] of Object.entries(boon)) held[what] += by;
    }
    say(text, life < 0 || boon?.hand < 0 || boon?.foeLife > 0 ? 'bad' : 'good');
  }

  function find(thing) {
    if (thing.kind === 'SPOT') { fortune(thing); return false; }
    if (thing.kind !== 'CHEST') { show('stairs'); return true; }
    const guard = run().dungeon.foes.find(foe => foe.room === thing.room);
    if (guard) { say(`${guard.name} guards this chest.`); return false; }
    thing.open = true;
    const gold = thing.gold * (1 + (run().dungeon.ring ?? 0));
    you().gold += gold;
    if (thing.rarity) { show('chest', gold, pick(ofRarity(thing.rarity))); return true; }
    say(`The chest holds ${gold} gold.`, 'good');
    return false;
  }

  const chest = (gold, card) => {
    const take = () => { collect(card); close(); };
    return {
      kind: 'reward', title: 'Treasure', lines: [`The chest holds ${gold} gold and a card.`],
      cards: [{ id: 'card', card: card.id, do: take }],
      choices: [{ id: 'card', label: `Take ${card.name}`, do: take }],
    };
  };

  /** The way out, at either end. Only an empty dungeon pays its hoard. */
  const stairs = () => {
    const { name, foes, ring = 0 } = run().dungeon;
    const out = () => { close(); run().dungeon = null; world.rest(); };
    return foes.length ? {
      kind: 'stairs', title: name,
      lines: [`${foes.length === 1 ? 'One enemy still guards' : `${foes.length} enemies still guard`} the hoard.`, 'If you leave now, the dungeon will have changed when you come back.'],
      choices: [{ id: 'stay', label: 'Stay', do: close }, { id: 'out', label: 'Climb out', tone: 'leave', do: out }],
    } : {
      kind: 'stairs', title: name, lines: ['Nobody is left to guard the hoard.'],
      choices: [{ id: 'hoard', label: 'Take the hoard', do() {
        out();
        run().cleared++;
        progress('dungeons_cleared');
        const [gold, found] = [(20 + roll(40)) * (1 + ring), 1 + roll(2) + ring];
        you().gold += gold;
        you().gems += found;
        say(`The dungeon is cleared. You find ${gold} gold and ${found === 1 ? 'a gem' : `${found} gems`}.`, 'good');
        for (let i = 0; i <= ring; i++) collect(pick(ofRarity('R')));
        learn('Among the hoard lies a World Magic,');
      } }],
    };
  };

  // -- What the player carries ---------------------------------------------------

  /** from: the page to go back to, or nothing for the map. */
  const deck = (...from) => {
    const spells = run().deck.map(id => CARDS.get(id));
    const count = test => spells.filter(test).length;
    const free = has('tome_of_enlightenment');
    const heading = (pile, ids) => `${pile}, ${ids.length} ${ids.length === 1 ? 'card' : 'cards'}`;
    const move = (from, to, id) => {
      run()[from] = without(run()[from], id);
      run()[to].push(id);
    };
    const slot = run().slot ?? 0;
    /** Puts this deck aside and takes out another. A deck not used yet starts as a copy of this one. */
    const take = next => {
      const decks = (run().decks ??= []);
      const owned = [...run().deck, ...run().binder];
      decks[slot] = [...run().deck];
      const wanted = decks[next] ?? run().deck;
      const deck = [];
      for (const id of wanted) {
        const at = owned.indexOf(id);
        if (at >= 0) deck.push(...owned.splice(at, 1));
      }
      const gone = wanted.length - deck.length;
      Object.assign(run(), { deck, binder: owned, slot: next });
      if (gone) say(`${gone} ${gone === 1 ? 'card' : 'cards'} of deck ${next + 1} ${gone === 1 ? 'is' : 'are'} no longer yours.`, 'bad');
    };
    return {
      kind: 'deck', title: `Your deck, number ${slot + 1} of ${DECKS}`,
      lines: [`${count(isLand)} lands, ${count(isCre)} creatures, ${count(c => !isLand(c) && !isCre(c))} other spells. ${free ? 'Any number' : `Up to ${COPIES}`} of a card.`, colorLine(run().deck)].filter(Boolean),
      cards: [
        ...stacks(run().deck).map(({ card, copies }) => ({
          id: `out:${card.id}`, card: card.id, copies, group: heading('Deck', run().deck), about: { ...aboutOf(card), pile: 'deck' }, do: () => move('deck', 'binder', card.id),
        })),
        ...stacks(run().binder).map(({ card, copies }) => ({
          id: `in:${card.id}`, card: card.id, copies, group: heading('Collection', run().binder), about: { ...aboutOf(card), pile: 'collection' },
          off: !free && !isBasic(card.id) && run().deck.filter(id => id === card.id).length >= COPIES,
          do: () => move('binder', 'deck', card.id),
        })),
      ],
      choices: [
        ...Array.from({ length: DECKS }, (_, i) => ({ id: `deck${i + 1}`, label: `Deck ${i + 1}`, off: i === slot, do: () => take(i) })),
        from.length ? { ...leave('Done'), do: () => show(...from) } : leave('Done'),
      ],
    };
  };

  /** The web game's descriptions speak of steps and movement costs. */
  const describe = magic => ({
    dwarven_pick: 'You walk through mountains as fast as on plains.',
    amulet_of_swampwalk: 'You walk through swamps as fast as on plains.',
    nomads_map: 'Shows more land around you. Once every 10 seconds.',
    sword_of_resistance: 'Takes you to a town under attack, or one a mage holds.',
  }[magic.id] ?? magic.desc);

  const USES = {
    staff_of_thunder() {
      const { enemies, player } = world.current();
      if (!you().redAmulets || !enemies.length) return null;
      return () => {
        const far = e => Math.hypot(e.x - player.x, e.y - player.y);
        const nearest = enemies.reduce((a, b) => (far(b) < far(a) ? b : a));
        world.current().enemies = enemies.filter(e => e !== nearest);
        you().redAmulets--;
        say(`Lightning strikes ${nearest.name}.`, 'good');
      };
    },
    sword_of_resistance() {
      const target = tilesOf('TOWN').find(t => threats.on(t)) ?? tilesOf('TOWN').find(t => t.manaLink);
      return target && (() => { world.jump(target); arrive(target); });
    },
    nomads_map() {
      return world.current().time >= (run().mapReady ?? 0) && (() => {
        world.lookAround(3);
        run().mapReady = world.current().time + 10;
      });
    },
  };

  const magic = () => ({
    kind: 'magic', title: 'Magic',
    lines: [
      ...run().relics.map(id => `${RELICS[id].name}. ${RELICS[id].desc}`),
      ...WORLD_MAGICS.filter(m => has(m.id)).map(m => `${m.name}. ${describe(m)}`),
    ],
    choices: [
      ...WORLD_MAGICS.filter(m => has(m.id) && USES[m.id]).map(m => {
        const use = USES[m.id]();
        return { id: m.id, label: `Use ${m.name}`, off: !use, do() { close(); use(); } };
      }),
      leave('Done'),
    ],
  });

  // -- Coming and going ----------------------------------------------------------

  /** The page of the place on this tile, as show takes it, or null if there is nothing left to do there. */
  function pageOf(tile) {
    if (tile.structure === 'TOWN') return [tile.townData.conquered ? 'conquered' : 'town', tile];
    if (tile.structure === 'CASTLE') return tile.castleData.defeated ? null : ['castle', tile];
    if (tile.structure === 'RUIN') return tile.ruinData.looted ? null : ['ruin', tile];
    return tile.dungeonData?.clued ? ['dungeon', tile] : null;
  }

  /** The player has reached this place. True if that opened a page. */
  function arrive(tile) {
    if (tile.townData) {
      tile.townData.asked = false;
      if (run().delivery?.destTownName === tile.townData.name && !tile.townData.conquered) deliver();
      const attack = threats.on(tile);
      if (attack) {
        challenge(minion(tile, attack.color, attack.minion), ['defend', tile], ['callOff', tile]);
        return true;
      }
      look(tile);
      if (happening(tile)?.kind === 'thief') { show('thief', tile); return true; }
    }
    const page = pageOf(tile);
    if (page) show(...page);
    return Boolean(page);
  }

  /** One guest for each town that never had one. Drawn on the side, so that the rest of the journey stays as its seed has it. */
  function invite() {
    const random = createSeededRandom(run().random.state() ^ 0x2f6e2b1);
    for (const { townData } of tilesOf('TOWN')) {
      if (townData.guest === undefined) townData.guest = { who: Math.floor(random() * GUESTS.length) };
    }
  }

  return {
    arrive,
    find,
    take,
    pages: { town, shop, trade, market, sell, inn, guest, thief, gems, sage, guild, conquered, castle, victory, arzakon, ruin, dungeon, chest, stairs, deck, magic },
    outcomes,

    /** Decides what each guild hall offers, and who waits at the inns. A town has a guild hall if the map gave it a quest. */
    settle() {
      invite();
      for (const { townData } of tilesOf('TOWN')) {
        const { quest } = townData;
        if (quest?.conditionType !== 'delivery') { if (quest) townData.offer = pick(quests()); continue; }
        // The map maker can drown the town it should go to.
        const exists = tilesOf('TOWN').some(t => t.townData.name === quest.destTownName);
        if (!exists) continue;
        // A mana link would strengthen a mage (Section 26.5), so the player gets a favor instead.
        townData.errand = { ...quest, rewardType: quest.rewardType === 'manalink' ? pick(Object.keys(FAVORS)) : quest.rewardType };
        if (quest.rewardType === 'card') townData.errand.card = pick(byChance(pool())).id;
      }
    },

    /** Quests in an older save follow the rules of this version. One that is already done stays done. */
    refresh() {
      invite();
      const rules = quest => quests().find(q => q.title === quest?.title);
      for (const { townData } of tilesOf('TOWN')) townData.offer = rules(townData.offer) ?? townData.offer;
      const { quest } = run();
      if (quest && quest.count < quest.condition.target) Object.assign(quest, rules(quest));
    },

    /** The place that what the player has promised leads to, or null if there is none or they don't know one. */
    goal() {
      const { quest, delivery } = run();
      if (delivery) return townNamed(delivery.destTownName) ?? null;
      const known = quest && quest.count < quest.condition.target && {
        dungeons_cleared: () => tilesOf('DUNGEON'),
        mages_defeated: () => tilesOf('CASTLE').filter(t => world.current().opened.has(t)),
      }[quest.condition.type]?.().filter(t => world.placeOn(t) && !world.placeOn(t).done);
      if (!known?.length) return null;
      const { x, y } = world.current().player;
      const far = t => Math.hypot(t.x + 0.5 - x, t.y + 0.5 - y);
      return known.reduce((a, b) => (far(b) < far(a) ? b : a));
    },

    /** Pages the player can open at any time. */
    menu() {
      // The web game has no way to the deck from a dungeon, and World Magics work on the land.
      const chronicle = { id: 'chronicle', label: 'Chronicle', do: () => show('chronicle') };
      // Seldom needed, so it has no button on the map.
      const rules = { id: 'rules', label: 'Rules', tucked: true, do: () => show('rules') };
      if (run().dungeon) return [chronicle, rules];
      const here = world.placeHere();
      const page = here && pageOf(here);
      return [
        ...(page ? [{ id: 'place', label: world.placeOn(here).name, do: () => arrive(here) }] : []),
        { id: 'deck', label: 'Deck', do: () => show('deck') },
        ...(run().magics.length || run().relics.length ? [{ id: 'magic', label: 'Magic', do: () => show('magic') }] : []),
        chronicle,
        ...(campaign.alive().length ? [] : [{ id: 'arzakon', label: 'Face Arzakon', do: () => show('arzakon') }]),
        rules,
      ];
    },
  };
}
