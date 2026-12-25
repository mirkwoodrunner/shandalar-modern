// src/session/campaign.js
// The campaign around the journey: who the player is, what they own, whom they
// meet and what a duel changes. The non-React counterpart of
// useOverworldController.js, under docs/SYSTEMS.md, Sections 22 to 27, 33 and 34.
//
// The duel itself runs elsewhere. This hands out its setup and takes back its
// result, and that is all the two know about each other.
//
// Whatever needs the player is a page: a function that returns a window, as
// { kind, title, lines, cards, choices }. Each card and choice has an id and
// what picking it does. The host only sees the data, draws it, and sends back
// an id. Time stands still while a page is open.
//
// The campaign can be saved at any moment, so its state is all data. The open page
// is the name of a function in `pages` and its arguments, and what a duel changes
// is the name of one in `outcomes` and its arguments. Never keep a function there.
//
// Cards the hosted duel can't play yet (cardSupport.js) never turn up here.

import { COLORS, MAGE_NAMES } from '../engine/MapGenerator.js';
import { ARCHETYPES } from '../data/cards.js';
import DIFFICULTIES, { ARTIFACT_RARITY_MAP, RARITY_WEIGHTS, generateStartingDeck } from '../data/difficulties.js';
import { createOverworld } from './overworld.js';
import { CARDS, poolFor } from './cardPool.js';
import { createDungeon } from './dungeon.js';
import { createPlaces } from './campaignPlaces.js';
import { createThreats } from './campaignThreats.js';
import { readSave, writeSave } from './campaignSave.js';
import { unsupportedCards } from './cardSupport.js';
import { createSeededRandom, installSeededRandom } from './seededRandom.js';

const START_GOLD = { W: 40, U: 50, B: 35, R: 40, G: 30 };

const FLAVOR = {
  aggro: 'Favors swift and overwhelming force.',
  control: 'Patient and precise, seeks advantage.',
  combo: 'Assembles arcane power for a devastating strike.',
  bomb: 'Commands overwhelming magical force.',
};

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
  const say = (text, tone = 'info') => run.news.push({ text, tone });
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
  const pool = () => poolFor(run.ante);
  const ofRarity = rarity => pool().filter(c => c.rarity === rarity);
  const collect = (card, how) => {
    run.binder.push(card.id);
    say(how ?? `${card.name} joins your collection.`, 'good');
  };

  const world = createOverworld({
    shopPool: pool,
    cost(tile) {
      const { id, moveC } = tile.terrain;
      if ((id === 'MOUNTAIN' && has('dwarven_pick')) || (id === 'SWAMP' && has('amulet_of_swampwalk'))) return 1;
      return owns('boots') ? Math.max(1, moveC - 1) : moveC;
    },
    entered(tile, seen) { return threats.entered(tile, seen); },
    arrived(tile) { return places.arrive(tile); },
    tick(slice) { return threats.tick(slice); },
  });

  const campaign = {
    get run() { return run; },
    world, roll, pick, say, has, owns, show, close, tilesOf, changed, pool, ofRarity, collect, challenge, progress, finish,
    life: tier => DIFFICULTIES[run.difficulty].tierLife[Math.min(tier - 1, 2)],
    bossLife: () => DIFFICULTIES[run.difficulty].bossBase + run.defeated.length * DIFFICULTIES[run.difficulty].bossPerKill,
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

  /** The web game's starting deck, with cards the duel can't play yet drawn again from the same kind. */
  function startingDeck(color, difficulty, seed) {
    const restore = installSeededRandom(seed ^ 0x2545f491);
    let deck;
    try { deck = generateStartingDeck(color, difficulty, seed, run.ante); } finally { restore(); }
    const count = {};
    return deck.map(id => {
      const card = CARDS.get(id);
      let chosen = id;
      if (unsupportedCards([card], run.ante).length) {
        const weight = c => RARITY_WEIGHTS[c.color ? c.rarity : ARTIFACT_RARITY_MAP[c.rarity]] ?? 0;
        const same = pool().filter(c => c.color === card.color && weight(c) && (count[c.id] ?? 0) < 4);
        let left = run.random() * same.reduce((sum, c) => sum + weight(c), 0);
        chosen = (same.find(c => (left -= weight(c)) < 0) ?? same[0]).id;
      }
      count[chosen] = (count[chosen] ?? 0) + 1;
      return chosen;
    });
  }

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

  function over(title, line) {
    const { defeated, saved, cleared, deck, binder } = run;
    return {
      kind: 'over', title,
      lines: [line, `Mages defeated ${defeated.length} of 5. Towns saved ${saved}. Dungeons cleared ${cleared}. Cards owned ${deck.length + binder.length}.`],
      choices: [{ id: 'leave', label: 'Leave Shandalar', do: close }],
    };
  }

  // -- Meeting somebody ----------------------------------------------------------

  /**
   * Opens the window before a duel.
   * foe: { deck, name, tier or life, flavor?, color?, mod?, ownLife?, ante? }. An ante of false means this
   * duel is never for ante, whatever the campaign is played for.
   * outcome: the name of what the result changes, and its arguments. Without a flee there is no way
   * around it. flee: the name and arguments of what buying them off does, or [] if that is nothing.
   */
  function challenge(foe, outcome, flee = null) {
    const { deck, tier } = foe;
    show('encounter', {
      ...foe,
      life: foe.life ?? campaign.life(tier),
      price: flee ? Math.max(5, tier * 15 + roll(10)) : 0,
      flavor: foe.flavor ?? FLAVOR[ARCHETYPES[deck].strategy] ?? 'A dangerous adversary.',
      color: foe.color ?? ARCHETYPES[deck].color[0],
      ante: run.ante && foe.ante !== false,
    }, outcome, flee);
  }

  function encounter(foe, outcome, flee) {
    const { name, tier, mod, life, price, flavor, color } = foe;
    return {
      kind: 'encounter', title: name, color,
      lines: [
        flavor,
        ...(mod ? [`${mod.name}. ${mod.desc}`] : []),
        ...(tier && has('orb_of_knowing') ? [`Tier ${tier}.`] : []),
        `You have ${foe.ownLife ?? run.you.life} life. They have ${life}.`,
        ...(foe.ante ? ['You play for ante. Each side stakes a card, and the winner keeps both.'] : []),
        ...(run.ante && !foe.ante ? [`Nothing is at stake here.${deckFor(foe).length < run.deck.length ? ' Your ante cards stay out of your deck.' : ''}`] : []),
        ...(flee ? [] : ["There is no way out of this one."]),
      ],
      choices: [
        { id: 'fight', label: 'Fight', tone: 'fight', do: () => fight(foe, outcome) },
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

  function fight(foe, outcome) {
    close();
    run.outcome = outcome;
    run.duel = {
      seed: roll(2 ** 31), opponent: foe.deck, opponentLife: foe.life,
      playerDeck: deckFor(foe), life: foe.ownLife ?? run.you.life, binderIds: [...run.binder], castleMod: foe.mod,
      handBonus: owns('focus') ? 1 : 0, ante: Boolean(foe.ante),
    };
  }

  function meet(enemy) {
    challenge({ deck: enemy.archKey, name: enemy.name, tier: enemy.tier, color: enemy.color }, ['road', enemy.color], enemy.henchman ? null : []);
  }

  function road(won, color) {
    if (!won) { say('Defeated.', 'bad'); return; }
    progress('monster_wins');
    const gold = 5 + roll(15);
    run.you.gold += gold;
    const amulet = color === 'R';
    if (amulet) run.you.redAmulets++;
    say(`Victory. You find ${gold} gold${amulet ? ' and a red amulet' : ''}.`, 'good');
    show('reward', pick(pool().filter(c => c.color === color)), campaign.clue());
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
    if (gone.length) say(`Lost for good: ${names(gone)}.`, 'bad');
  }

  const pages = { over, encounter, reward, ...places.pages };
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
      you: { ...you, deck: run.deck.length, binder: run.binder.length },
      task: unknown ? `${task}. ${unknown}` : task, target: goal && world.placeOn(goal),
      mages: COLORS.map(color => ({ color, name: MAGE_NAMES[color], links: links[color], defeated: defeated.includes(color) })),
      threshold: campaign.threshold(),
      attacks: dungeon ? [] : threats.view(),
      menu: run.page || duel || over ? [] : places.menu(),
      news, found, window: open(), duel, over,
    });
  }

  const journey = () => JSON.stringify({ ...world.map(), deck: run.deck, view: JSON.parse(result()) });
  const busy = () => Boolean(run.page || run.duel || run.over);

  return {
    /** For tests and other src/session code only. */
    current: () => run,
    world,

    /** Starts a journey: { seed, color, difficulty, ante }. Returns the map and the first view. */
    start(setupJson) {
      const { seed, color = 'R', difficulty = 'APPRENTICE', ante = false } = JSON.parse(setupJson);
      if (!START_GOLD[color] || !DIFFICULTIES[difficulty]) throw new Error(`Unknown start: ${color}, ${difficulty}`);
      const life = DIFFICULTIES[difficulty].startingLife;
      run = {
        random: createSeededRandom(seed ^ 0x1b873593), difficulty, ante: ante === true,
        you: { color, life, maxLife: life, gold: START_GOLD[color], gems: 0, redAmulets: 0 },
        deck: [], binder: [], magics: [], relics: [], quest: null, delivery: null,
        defeated: [], saved: 0, cleared: 0, links: { W: 0, U: 0, B: 0, R: 0, G: 0 },
        page: null, duel: null, outcome: null, over: null, dungeon: null, below: 0, news: [], found: [],
      };
      world.start(seed);
      places.settle();
      threats.begin();
      run.deck = startingDeck(color, difficulty, seed);
      return journey();
    },

    /** Everything about the campaign at this moment, as text. */
    save: () => writeSave({ run, world: world.current(), threats: threats.save() }),

    /** Goes on with a saved campaign. Returns the same as start. */
    resume(text) {
      const saved = readSave(text);
      run = saved.run;
      world.resume(saved.world);
      threats.resume(saved.threats);
      places.refresh();
      // Saves from before dungeons could be walked don't have it.
      run.below ??= 0;
      // Nor were those from before ante played for it.
      run.ante ??= false;
      campaign.dungeon.resume();
      return journey();
    },

    /** Lets time pass. See overworld.js for the input. Does nothing while a page is open. */
    pass(slices, inputJson) {
      if (busy()) return result();
      if (run.dungeon) {
        const foe = campaign.dungeon.pass(slices, JSON.parse(inputJson));
        if (foe) challenge({ deck: foe.deck, name: foe.name, tier: foe.tier, color: foe.color }, ['descend', foe.id]);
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
      const offered = [...(page?.choices ?? []), ...(page?.cards ?? [])].find(c => c.id === id && !c.off);
      if (!offered) throw new Error(`Nothing called ${id} can be chosen now.`);
      offered.do();
      return result();
    },

    /** The duel is over: { won, life, ante? }. See settle for the ante. A duel that broke down has no won, and changes nothing. */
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
      } else if (run.dungeon) campaign.dungeon.remove(run.outcome[1]); // Or they would meet again at once.
      world.rest();
      return result();
    },
  };
}
