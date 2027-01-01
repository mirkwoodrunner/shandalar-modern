// src/session/campaign.js
// The campaign around the journey: who the player is, what they own, whom they
// meet and what a duel changes. The non-React counterpart of
// useOverworldController.js, under docs/SYSTEMS.md, Sections 22 to 27, 33 and 34.
//
// The duel itself runs elsewhere. This hands out its setup and takes back its
// result, and that is all the two know about each other.
//
// Whatever needs the player is a page: a function that returns a window, as
// { kind, title, lines, cards, rows, choices }. Each card and choice has an id and
// what picking it does, except cards that are only there to be looked at (fixed).
// Rows are { text, note, tone }, a list to read. The host only sees the data, draws it, and sends back
// an id. Time stands still while a page is open.
//
// The campaign can be saved at any moment, so its state is all data. The open page
// is the name of a function in `pages` and its arguments, and what a duel changes
// is the name of one in `outcomes` and its arguments. Never keep a function there.
//
// Cards the hosted duel can't play yet (cardSupport.js) never turn up here.

import { COLORS, MAGE_NAMES, dungeonRule } from '../engine/MapGenerator.js';
import { ARCHETYPES } from '../data/cards.js';
import { LEVELS, LEVEL_LIFE, pickEnemy, usualLevel } from '../data/roster.js';
import { CARD_SETS } from '../data/cardSets.js';
import { deckIn } from '../data/decksSpectralChaos.js';
import DIFFICULTIES from '../data/difficulties.js';
import { createOverworld } from './overworld.js';
import { CARDS, byChance, poolFor, treasureLands } from './cardPool.js';
import { createDungeon } from './dungeon.js';
import { RELICS, createPlaces } from './campaignPlaces.js';
import { FOOD, createThreats } from './campaignThreats.js';
import { LAND_CHANCE, mixedLands } from './lands.js';
import { readSave, writeSave } from './campaignSave.js';
import { stakesOf } from './duelHost.js';
import { tileAt } from './walking.js';
import { effectOf } from './rules.js';
import { createSeededRandom } from './seededRandom.js';
import { startingDeck } from './startingDeck.js';
import { riddle } from './riddles.js';

/**
 * Who roams the land has one of nine levels, from a mix that rises with the lairs entered
 * (roster.js). The henchmen and the machines of the dungeons have no level of their own. Their
 * strength is held down instead: to the first before RAMP[0] lairs, the second before RAMP[1].
 */
export const RAMP = [2, 5];

/** The level of an enemy, as the strength from 1 to 3 that gold and prices go by. */
const strengthOf = level => Math.ceil(level / 3);

/** What the roster says about somebody, as an enemy or a duel has it. */
const fromRoster = ({ name, archKey, color, level }) => ({ name, archKey, deck: archKey, color, level, tier: strengthOf(level) });

/** Of the life in difficulties.js, which the web game uses too, what enemies have here. */
const ENEMY_LIFE = 0.85;
/** How much faster a road is, and how much slower a traveller without food. */
export const ROAD = 1.3;
export const STARVING = 2;

const COLOR_WORDS = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
const START_GOLD = { W: 40, U: 50, B: 35, R: 40, G: 30 };

const FLAVOR = {
  aggro: 'Favors swift and overwhelming force.',
  control: 'Patient and precise, seeks advantage.',
  combo: 'Assembles arcane power for a devastating strike.',
  bomb: 'Commands overwhelming magical force.',
};

/** What a save from before any of this could be chosen gets. */
const USUAL = { name: '', cards: 'CLASSIC', ruleset: 'CLASSIC', food: true };

/** How many entries the chronicle keeps. */
const CHRONICLE = 200;

/** A number with a comma between thousands. */
const points = n => String(n).replace(/\B(?=(\d{3})+$)/g, ',');

/** What to say about a quest that leads somewhere, while the player knows no such place. */
const NOWHERE = {
  dungeons_cleared: 'You know of no dungeon yet. Sages sell clues.',
  mages_defeated: 'You have found no castle yet.',
};

export function createCampaign() {
  /** Everything about this campaign, as plain data. */
  let run = null;

  // -- What the parts of the campaign share --------------------------------------

  const roll = n => Math.floor(run.random() * n);
  const pick = list => list[roll(list.length)];
  /** Writes something down in the chronicle without telling the player now. */
  const note = (text, tone = 'info') => {
    run.chronicle.push({ time: world.current().time + run.below, text, tone });
    if (run.chronicle.length > CHRONICLE) run.chronicle.shift();
  };
  const say = (text, tone = 'info') => { run.news.push({ text, tone }); note(text, tone); };
  const has = magic => run.magics.includes(magic);
  const owns = relic => run.relics.includes(relic);

  /** Opens a page, by its name and arguments, in place of the one that is open. */
  const show = (name, ...about) => { run.page = [name, ...about]; };
  const call = (table, [name, ...about], ...first) => table[name](...first, ...about);
  /** The open page as a window, worked out afresh, or null. */
  const open = () => run.page && call(pages, run.page);
  const close = () => { run.page = null; };

  const tilesOf = kind => world.current().tiles.flat().filter(t => t.structure === kind);
  /** Tells the host that a place looks different now, or has just become known. */
  const changed = tile => run.found.push(world.placeOn(tile));

  /** Every card this campaign can hand out. */
  const pool = () => poolFor(run.ante, run.cards);
  const ofRarity = rarity => byChance([...pool(), ...treasureLands(run.cards)].filter(c => c.rarity === rarity));
  const collect = (card, how) => {
    run.binder.push(card.id);
    say(how ?? `${card.name} joins your collection.`, 'good');
  };

  const world = createOverworld({
    shopPool: pool,
    cost(tile) {
      const { id, moveC } = tile.terrain;
      const easy = (id === 'MOUNTAIN' && has('dwarven_pick')) || (id === 'SWAMP' && has('amulet_of_swampwalk'));
      const land = easy ? 1 : owns('boots') ? Math.max(1, moveC - 1) : moveC;
      // A road is quicker than whatever it crosses, and an empty pack slows everything.
      return land / (tile.road ? ROAD : 1) * (run.food && run.you.rations === 0 ? STARVING : 1);
    },
    choose: random => draw(null, random),
    entered(tile, seen) { return threats.entered(tile, seen); },
    arrived(tile) { return places.arrive(tile); },
    tick(slice) { return threats.tick(slice); },
  });

  const campaign = {
    get run() { return run; },
    world, roll, pick, say, has, owns, show, close, tilesOf, changed, pool, ofRarity, collect, challenge, draw, drawAt, lair, fight, deckFor: foe => deckFor(foe), progress, finish,
    life: tier => Math.round(DIFFICULTIES[run.difficulty].tierLife[Math.min(tier - 1, 2)] * ENEMY_LIFE),
    lifeOfLevel: level => Math.round((LEVEL_LIFE[level - 1] + DIFFICULTIES[run.difficulty].tierLife[0] - DIFFICULTIES.APPRENTICE.tierLife[0]) * ENEMY_LIFE),
    bossLife: () => Math.round((DIFFICULTIES[run.difficulty].bossBase + run.defeated.length * DIFFICULTIES[run.difficulty].bossPerKill) * ENEMY_LIFE),
    alive: () => COLORS.filter(c => !run.defeated.includes(c)),
    threshold: () => (owns('ward') ? 5 : 3),
    /** Points the way to a dungeon nobody has told the player about yet. Null if there is none left. */
    clue() {
      const hidden = tilesOf('DUNGEON').filter(t => !t.dungeonData.clued);
      return hidden.length ? pick(hidden) : null;
    },
    reveal(dungeon) {
      dungeon.dungeonData.clued = true;
      world.chart(dungeon);
      changed(dungeon);
      say(`${dungeon.dungeonData.name} is on your map.`, 'good');
    },
  };
  const threats = createThreats(campaign);
  const places = createPlaces(campaign, threats);
  campaign.dungeon = createDungeon(campaign, { reached: thing => places.find(thing) });

  // -- The player ----------------------------------------------------------------

  /** Something a quest may be counting has happened. */
  function progress(type, by = 1) {
    const { quest } = run;
    if (quest?.condition.type !== type || quest.count >= quest.condition.target) return;
    quest.count = Math.min(quest.condition.target, quest.count + by);
    if (quest.count === quest.condition.target) say(`${quest.title} is done. Any guild hall will pay you.`, 'good');
  }

  /** The end of the campaign, one way or the other. */
  function finish(won, title, line) {
    run.over = won ? 'won' : 'lost';
    show('over', title, line);
  }

  /** What the campaign is worth, in the web game's points: [what for, how many]. */
  function merits() {
    const { over: end, defeated, saved, cleared, seized } = run;
    const cards = [...run.deck, ...run.binder];
    const { treasures } = CARD_SETS[run.cards];
    const treasured = cards.filter(id => treasures.cards.includes(id)).length;
    return [
      ...(end === 'won' ? [['Shandalar freed', 1000]] : []),
      [`Mages defeated: ${defeated.length}`, defeated.length * 50],
      [`Dungeons cleared: ${cleared}`, cleared * 10],
      [`Towns saved: ${saved}`, saved * 5],
      [`Cards owned: ${cards.length}`, cards.length * 2],
      ...(treasured ? [[`Of the ${treasures.name}: ${treasured}`, treasured * 100]] : []),
      ...(seized ? [[`Towns lost to mages: ${seized}`, seized * -25]] : []),
    ];
  }
  const score = () => Math.max(0, merits().reduce((sum, [, worth]) => sum + worth, 0));

  function over(title, line) {
    const [total, { best }] = [score(), run];
    return {
      kind: 'over', title,
      lines: [line, ...(best ? [total > best ? `Your best score so far. It was ${points(best)}.` : `Your best score is ${points(best)}.`] : [])],
      rows: [...merits().map(([text, worth]) => ({ text, note: points(worth) })), { text: 'Score', note: points(total), tone: 'good' }],
      choices: [{ id: 'leave', label: 'Leave Shandalar', do: close }],
    };
  }

  // -- Meeting somebody ----------------------------------------------------------

  const lairs = () => run.lairs?.length ?? 0;

  /** The strongest somebody without a level can be by now. */
  const most = () => (lairs() < RAMP[0] ? 1 : lairs() < RAMP[1] ? 2 : Infinity);

  /** Somebody from the mix of this moment, of one color if asked. */
  function draw(color = null, random = run.random) { return fromRoster(pickEnemy(lairs(), random, color)); }

  /**
   * The same for somebody a page tells about. The page is made anew at every look, so what is drawn depends only on who and
   * where (`about`), and on the lairs entered.
   */
  function drawAt(color, about) {
    let seed = 2166136261;
    for (const c of `${run.seed ?? 0}|${lairs()}|${about}`) seed = Math.imul(seed ^ c.charCodeAt(0), 16777619);
    return draw(color, createSeededRandom(seed >>> 0));
  }

  /** Whoever roams and is now further below the mix than it reaches makes way for somebody else. */
  function renew() {
    for (const enemy of world.current().enemies) {
      if (enemy.henchman || enemy.level >= usualLevel(lairs()) - 1) continue;
      const { name, archKey, color, level, tier } = draw();
      Object.assign(enemy, { name, archKey, color, level, tier });
    }
  }

  /** The player goes into a dungeon or a castle. */
  function lair({ x, y }) {
    const place = `${x},${y}`;
    if (run.lairs?.includes(place)) return;
    (run.lairs ??= []).push(place);
    renew();
  }

  /** The strength and the deck of somebody who plays as the enemies of a color do. */
  function enemy(color, strength) {
    const tier = Math.min(strength, most());
    return { tier, deck: deckIn(run.cards, monsterDeck(color, tier)) };
  }

  /**
   * Opens the window before a duel.
   * foe: { deck, name, tier or life, flavor?, color?, mod?, ownLife?, ante?, field? }. An ante of false means this
   * duel is never for ante, whatever the campaign is played for.
   * outcome: the name of what the result changes, and its arguments. Without a flee there is no way
   * around it. flee: the name and arguments of what buying them off does, or [] if that is nothing.
   */
  function challenge(foe, outcome, flee = null) {
    // Somebody too strong for now plays as one of the mix does. A machine, which has no color, only has less life.
    const color = foe.color ?? ARCHETYPES[foe.deck].color[0];
    const early = !foe.level && foe.tier > most();
    const instead = early && color ? drawAt(color, foe.name) : null;
    const tier = early ? (instead?.tier ?? most()) : foe.tier;
    const level = instead?.level ?? foe.level;
    const deck = deckIn(run.cards, instead?.deck ?? foe.deck);
    const met = {
      ...foe,
      tier,
      deck,
      level,
      life: foe.life ?? (level ? campaign.lifeOfLevel(level) : campaign.life(tier)),
      price: flee ? Math.max(5, tier * 15 + roll(10)) : 0,
      flavor: foe.flavor ?? FLAVOR[ARCHETYPES[deck].strategy] ?? 'A dangerous adversary.',
      color: foe.color ?? ARCHETYPES[deck].color[0],
      ante: run.ante && foe.ante !== false,
    };
    // The duel is settled now, so that both stakes can be seen before it is accepted.
    met.seed = roll(2 ** 31);
    if (met.ante) met.stakes = stakesOf(duelWith(met));
    show('encounter', met, outcome, flee);
  }

  /** What fortune spots have done to the next duel in this dungeon. */
  const boon = () => run.dungeon?.boon ?? { hand: 0, foeLife: 0 };
  const lifeOf = foe => Math.max(1, foe.life + boon().foeLife);

  /** What the dungeon that the player is in does to its duels. Visits from before the rules worked have none. */
  const ruleHere = () => dungeonRule({ id: run.dungeon?.rule });

  function encounter(foe, outcome, flee) {
    const { name, tier, level, price, flavor, color } = foe;
    const life = lifeOf(foe);
    const mod = foe.mod ?? ruleHere();
    return {
      kind: 'encounter', title: name, color,
      lines: [
        flavor,
        ...(mod ? [`${mod.name}. ${mod.desc}`] : []),
        ...(tier && has('orb_of_knowing') ? [level ? `Level ${level} of ${LEVELS}.` : `Tier ${tier}.`] : []),
        `You have ${foe.ownLife ?? run.you.life} life. They have ${life}.`,
        ...(boon().hand ? [`You start with ${Math.abs(boon().hand)} ${boon().hand > 0 ? 'more' : 'less'} ${Math.abs(boon().hand) === 1 ? 'card' : 'cards'}.`] : []),
        ...(foe.riddle ? [`"Answer, and you may pass." ${foe.riddle.question}`] : []),
        ...(foe.ante ? ['You play for ante. Each player antes a card, and the winner keeps both.'] : []),
        ...(run.ante && !foe.ante ? [`This duel isn't played for ante.${deckFor(foe).length < run.deck.length ? ' Your ante cards stay out of your deck.' : ''}`] : []),
        ...(flee ? [] : ["There is no way out of this one."]),
      ],
      cards: [['yours', 'Your ante'], ['theirs', 'Their ante']].filter(([side]) => foe.stakes?.[side])
        .map(([side, label]) => ({ id: side, card: foe.stakes[side], label, fixed: true })),
      choices: [
        ...(foe.riddle?.answers ?? []).map((answer, i) => ({ id: `answer${i}`, label: answer, do: () => answered(foe, outcome, i === foe.riddle.right) })),
        { id: 'fight', label: foe.riddle ? 'Fight instead' : 'Fight', tone: 'fight', do: () => fight(foe, outcome) },
        ...(flee ? [
          { id: 'pay', label: `Pay ${price} gold`, off: run.you.gold < price, do() {
            run.you.gold -= price;
            say(`You pay ${price} gold and go your way.`);
            close();
            if (flee.length) call(outcomes, flee, null);
          } },
          { id: 'withdraw', label: 'Withdraw', tone: 'leave', do() {
            say('You withdraw.');
            close();
          } },
        ] : []),
      ],
    };
  }

  /** Ante cards say themselves that they leave the deck when nobody plays for ante. */
  const deckFor = foe => run.deck.filter(id => foe.ante || !CARDS.get(id).anteOnly);

  /** Where a duel is fought: underground, in a mage's castle, at an inn, or on the land the player stands on. For looks only. */
  function fieldOf({ mod, field, color }) {
    if (run.dungeon) return { field: 'DUNGEON' };
    if (mod || field) return { field: field ?? 'CASTLE', fieldColor: field ? undefined : color };
    const { tiles, player } = world.current();
    return { field: tileAt(tiles, player.x, player.y).terrain.id };
  }

  /** The setup of the duel with them. */
  const duelWith = foe => ({
    // An encounter in an older save has no seed yet.
    seed: foe.seed ?? roll(2 ** 31), opponent: foe.deck, foe: foe.name, opponentLife: lifeOf(foe),
    playerDeck: deckFor(foe), life: foe.ownLife ?? run.you.life, binderIds: [...run.binder], castleMod: foe.mod, dungeonMod: ruleHere()?.id,
    handBonus: (owns('focus') ? 1 : 0) + boon().hand, ante: Boolean(foe.ante), ruleset: run.ruleset,
    ...fieldOf(foe),
  });

  function fight(foe, outcome) {
    close();
    note(`You fight ${foe.name}.`);
    run.outcome = outcome;
    run.duel = duelWith(foe);
    if (run.dungeon) delete run.dungeon.boon;
  }

  /** A right answer and the guard is gone, with nothing to win from them. A wrong one and they fight. */
  function answered(foe, outcome, right) {
    if (!right) {
      say('Wrong.', 'bad');
      fight(foe, outcome);
      return;
    }
    close();
    campaign.dungeon.remove(outcome[1]);
    say(`"So it is." ${foe.name} lets you pass.`, 'good');
    if (!run.dungeon.foes.length) say('The last guard is gone. The hoard is yours when you climb out.', 'good');
  }

  function meet(enemy) {
    challenge({ deck: enemy.archKey, name: enemy.name, tier: enemy.tier, level: enemy.level, color: enemy.color }, ['road', enemy.color, enemy.henchman], enemy.henchman ? null : []);
  }

  function road(won, color, henchman) {
    if (!won) { say('Defeated.', 'bad'); return; }
    if (henchman) threats.beaten(color);
    progress('monster_wins');
    const gold = 5 + roll(15);
    run.you.gold += gold;
    // An amulet of their color. Red ones have a count of their own, as they had before there were others.
    const amulet = COLOR_WORDS[color];
    if (color === 'R') run.you.redAmulets++;
    else if (amulet) (run.you.amulets ??= {})[color] = (run.you.amulets[color] ?? 0) + 1;
    say(`Victory. You find ${gold} gold${amulet ? ` and a ${amulet} amulet` : ''}.`, 'good');
    const card = pick(byChance(pool().filter(c => c.color === color)));
    // Now and then a land for two colors. Drawn on the side, so that the rest of the journey stays as its seed has it.
    const aside = createSeededRandom(run.random.state() ^ 0x1f83d9ab);
    const lands = mixedLands(run.cards, color);
    show('reward', aside() < LAND_CHANCE.reward && lands.length ? lands[Math.floor(aside() * lands.length)] : card, campaign.clue());
    threats.newcomer();
  }

  function reward(card, dungeon) {
    const take = () => { collect(card); close(); };
    return {
      kind: 'reward', title: 'Victory', lines: [dungeon ? 'Take the card, or learn where a dungeon lies.' : 'Take your reward.'],
      cards: [{ id: 'card', card: card.id, do: take }],
      choices: [
        { id: 'card', label: `Take ${card.name}`, do: take },
        ...(dungeon ? [{ id: 'clue', label: `Find ${dungeon.dungeonData.name}`, do() { campaign.reveal(dungeon); close(); } }] : []),
      ],
    };
  }

  /**
   * Who owns which cards after a duel for ante (Section 26). yours and theirs are the two stakes. gained and
   * lost are cards that a card in the duel has given a new owner for good, whoever won. All are card ids.
   */
  function settle(won, { yours, theirs, gained, lost }) {
    const names = ids => ids.map(id => CARDS.get(id).name).join(', ');
    const prizes = [...gained, ...(won ? theirs : [])];
    run.binder.push(...prizes);
    const gone = [...lost, ...(won ? [] : yours)].filter(id => {
      const pile = [run.deck, run.binder].find(cards => cards.includes(id));
      pile?.splice(pile.indexOf(id), 1);
      return pile;
    });
    if (prizes.length) say(`Yours to keep: ${names(prizes)}.`, 'good');
    if (gone.length) say(`Lost permanently: ${names(gone)}.`, 'bad');
  }

  /** Everything the player was told on the way, the newest first. */
  const chronicle = () => ({
    kind: 'chronicle', title: run.name ? `The chronicle of ${run.name}` : 'Chronicle', lines: [],
    rows: run.chronicle.map(({ time, text, tone }) => ({ text, tone, note: `${Math.floor(time / 60)}:${String(Math.floor(time % 60)).padStart(2, '0')}` })).reverse(),
    choices: [{ id: 'leave', label: 'Done', tone: 'leave', do: close }],
  });

  /** The cards and rules of this campaign, and what can be changed on the way: ante and food, from the next step or duel on. */
  const rules = () => {
    const turn = (what, on, off) => ({
      id: what, label: `${run[what] ? 'Stop' : 'Start'} ${on}`, do() { run[what] = !run[what]; note(run[what] ? `You start ${on}.` : off); },
    });
    return {
      kind: 'rules', title: 'Rules',
      lines: [
        `You play with the ${CARD_SETS[run.cards].name} cards. ${effectOf(run.ruleset)}`,
        run.ante ? 'You play for ante. Each player antes a card, and the winner keeps both.' : "You don't play for ante.",
        run.food ? `You eat a ration every ${threats.foodSeconds()} seconds of walking, and walk at half speed without any. Towns sell ${FOOD.pack} for ${FOOD.gold} gold.` : 'Walking costs nothing.',
      ],
      choices: [
        turn('ante', 'playing for ante', 'You stop playing for ante.'),
        turn('food', 'paying for food', 'You stop paying for food.'),
        { id: 'leave', label: 'Done', tone: 'leave', do: close },
      ],
    };
  };

  const pages = { over, encounter, reward, chronicle, rules, ...places.pages };
  /** Each gets whether the player won, and then its arguments. */
  const outcomes = { road, ...places.outcomes };

  // -- What the host sees --------------------------------------------------------

  function result(met = null) {
    const { you, news, found, duel, quest, delivery, defeated, links, over, dungeon } = run;
    run.news = [];
    run.found = [];
    const task = dungeon ? `${dungeon.foes.length || 'No'} ${dungeon.foes.length === 1 ? 'enemy' : 'enemies'} left`
      : delivery ? `Bring ${delivery.item} to ${delivery.destTownName}`
      : quest ? `${quest.title}, ${quest.count} of ${quest.condition.target}` : null;
    const goal = dungeon ? null : places.goal();
    const unknown = !dungeon && !delivery && !goal && quest?.count < quest?.condition.target && NOWHERE[quest.condition.type];
    const view = dungeon ? campaign.dungeon.view(met) : world.view(met);
    return JSON.stringify({
      ...view, time: view.time + run.below,
      you: { ...you, rations: run.food ? you.rations : null, name: run.name, deck: run.deck.length, binder: run.binder.length },
      task: unknown ? `${task}. ${unknown}` : task, target: goal && world.placeOn(goal),
      mages: COLORS.map(color => ({ color, name: MAGE_NAMES[color], links: links[color], defeated: defeated.includes(color) })),
      threshold: campaign.threshold(),
      attacks: dungeon ? [] : threats.view(),
      menu: run.page || duel || over ? [] : places.menu(),
      news, found, window: open(), duel, over, cards: run.cards, relics: run.relics, score: over ? score() : null,
    });
  }

  const journey = () => JSON.stringify({ ...world.map(), deck: run.deck, view: JSON.parse(result()) });
  const busy = () => Boolean(run.page || run.duel || run.over);

  return {
    /** For tests and other src/session code only. */
    current: () => run,
    world,

    /**
     * Starts a journey: { seed, name, color, difficulty, ante, relics, best, cards }. relics are ids from earlier campaigns,
     * and best is the best score so far. A player without a name is "you". Returns the map and the first view.
     */
    start(setupJson) {
      const { seed, name = '', color = 'R', difficulty = 'APPRENTICE', ante = false, relics = [], best = 0, cards = 'CLASSIC', land = 'SMALL' } = JSON.parse(setupJson);
      if (!START_GOLD[color] || !DIFFICULTIES[difficulty] || !CARD_SETS[cards]) throw new Error(`Unknown start: ${color}, ${difficulty}, ${cards}`);
      const life = DIFFICULTIES[difficulty].startingLife;
      run = {
        random: createSeededRandom(seed ^ 0x1b873593), name: name.trim(), difficulty, ante: ante === true, cards, ruleset: CARD_SETS[cards].ruleset, food: true,
        you: { color, life, maxLife: life, gold: START_GOLD[color], gems: 0, redAmulets: 0, rations: FOOD.start },
        deck: [], binder: [], magics: [], relics: [], quest: null, delivery: null,
        defeated: [], saved: 0, cleared: 0, seized: 0, best, chronicle: [], links: { W: 0, U: 0, B: 0, R: 0, G: 0 },
        page: null, duel: null, outcome: null, over: null, dungeon: null, below: 0, news: [], found: [], seed,
      };
      world.start(seed, land === 'LARGE');
      places.settle();
      threats.begin();
      note(run.name ? `${run.name} enters Shandalar.` : 'You enter Shandalar.');
      const known = Object.keys(RELICS).filter(id => relics.includes(id));
      known.forEach(places.take);
      if (known.length) note(`You bring ${known.map(id => RELICS[id].name).join(', ')}.`);
      run.deck = startingDeck({ color, difficulty, seed, ante: run.ante, random: run.random, cards });
      return journey();
    },

    /** Everything about the campaign at this moment, as text. */
    save: () => writeSave({ run, world: world.current(), threats: threats.save() }),

    /** Goes on with a saved campaign. Returns the same as start. */
    resume(text) {
      const saved = readSave(text);
      run = saved.run;
      // Old saves have no name, card set or rule to choose. A ruleset picked on the way, as was once possible, stays.
      for (const [key, usual] of Object.entries(USUAL)) run[key] ??= usual;
      world.resume(saved.world);
      threats.resume(saved.threats);
      places.refresh();
      // Saves from before dungeons could be walked don't have it.
      run.below ??= 0;
      // Nor food to carry.
      run.you.rations ??= FOOD.start;
      // Nor were those from before ante played for it.
      run.ante ??= false;
      // Nor did those count this. The towns the mages hold now are the least it can be.
      run.seized ??= Object.values(run.links).reduce((sum, n) => sum + n, 0);
      run.chronicle ??= [];
      campaign.dungeon.resume();
      // Saves from before enemies had levels.
      if (world.current().enemies.some(e => !e.henchman && !e.level)) renew();
      return journey();
    },

    /** Lets time pass. See overworld.js for the input. Does nothing while a page is open. */
    pass(slices, inputJson) {
      if (busy()) return result();
      if (run.dungeon) {
        const foe = campaign.dungeon.pass(slices, JSON.parse(inputJson));
        if (foe) {
          // The question comes from the dungeon and the guard, so that the rest of the campaign stays as its seed has it.
          const asked = foe.riddle ? riddle(pool(), createSeededRandom(run.dungeon.id ^ foe.id * 0x9e3779b1)) : undefined;
          challenge({ deck: foe.deck, name: foe.name, tier: foe.tier, level: foe.level, color: foe.color, riddle: asked }, ['descend', foe.id]);
        }
        return result(foe);
      }
      const met = world.pass(slices, JSON.parse(inputJson));
      if (met) meet(met);
      return result(met);
    },

    /** Opens one of the pages in the view's menu. */
    open(id) {
      if (busy()) return result();
      const entry = places.menu().find(m => m.id === id && !m.off);
      if (!entry) throw new Error(`Nothing called ${id} can be opened now.`);
      entry.do();
      return result();
    },

    /** Answers the open page with the id of a choice or a card. */
    choose(id) {
      const page = open();
      const offered = [...(page?.choices ?? []), ...(page?.cards ?? [])].find(c => c.id === id && !c.off && !c.fixed);
      if (!offered) throw new Error(`Nothing called ${id} can be chosen now.`);
      offered.do();
      return result();
    },

    /**
     * The duel is over: { won, life, ante? }. See settle for the ante. A draw has no won, and changes nothing but who owns what a card
     * in the duel gave away for good. Neither does a duel that broke down, which has no ante either.
     */
    finishDuel(resultJson) {
      if (!run.duel) throw new Error('No duel was started.');
      const { won, life, ante } = JSON.parse(resultJson);
      const staked = run.duel.ante;
      run.duel = null;
      if (won != null) {
        // One life would only lead to the next defeat.
        run.you.life = won ? Math.max(1, life) : Math.ceil(run.you.maxLife / 2);
        if (won) progress('duel_wins');
        call(outcomes, run.outcome, won);
        if (staked && ante) settle(won, ante);
      } else {
        if (life != null) say('Nobody wins.');
        if (staked && ante) settle(false, { ...ante, yours: [] });
        if (run.dungeon) campaign.dungeon.remove(run.outcome[1]); // Or they would meet again at once.
      }
      world.rest();
      return result();
    },
  };
}
