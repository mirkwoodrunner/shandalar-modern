// src/session/campaign.js
// The campaign around the journey: who the player is, what they own, whom they
// meet and what a duel changes. The non-React counterpart of
// useOverworldController.js, under docs/SYSTEMS.md, Sections 22 to 27, 33 and 34.
//
// The duel itself runs elsewhere. This hands out its setup and takes back its
// result, and that is all the two know about each other.
//
// Whatever needs the player is a window: { kind, title, lines, cards, choices }.
// The host draws it and sends back the id of what was picked. Time stands still
// while one is open.
//
// Cards the hosted duel can't play yet (cardSupport.js) never turn up here.

import { pickMonster } from '../engine/MapGenerator.js';
import { isLand } from '../engine/DuelCore.js';
import { ARCHETYPES, CARD_DB } from '../data/cards.js';
import DIFFICULTIES, { ARTIFACT_RARITY_MAP, RARITY_WEIGHTS, generateStartingDeck } from '../data/difficulties.js';
import { createOverworld } from './overworld.js';
import { unsupportedCards } from './cardSupport.js';
import { createSeededRandom, installSeededRandom } from './seededRandom.js';

const START_GOLD = { W: 40, U: 50, B: 35, R: 40, G: 30 };

const FLAVOR = {
  aggro: 'Favors swift and overwhelming force.',
  control: 'Patient and precise, seeks advantage.',
  combo: 'Assembles arcane power for a devastating strike.',
  bomb: 'Commands overwhelming magical force.',
};

export const CARDS = new Map(CARD_DB.map(c => [c.id, c]));
/** Every card this campaign can hand out. */
export const POOL = CARD_DB.filter(c => !isLand(c) && !c.anteOnly && !unsupportedCards([c]).length);

export function createCampaign() {
  const world = createOverworld({ shopPool: POOL });
  let run = null;

  // -- Chance --------------------------------------------------------------------

  const roll = n => Math.floor(run.random() * n);
  const pick = list => list[roll(list.length)];

  // -- The player ----------------------------------------------------------------

  const say = (text, tone = 'info') => run.news.push({ text, tone });

  /** The web game's starting deck, with cards the duel can't play yet drawn again from the same kind. */
  function startingDeck(color, difficulty, seed) {
    const restore = installSeededRandom(seed ^ 0x2545f491);
    let deck;
    try { deck = generateStartingDeck(color, difficulty, seed); } finally { restore(); }
    const count = {};
    return deck.map(id => {
      const card = CARDS.get(id);
      let chosen = id;
      if (unsupportedCards([card]).length) {
        const weight = c => RARITY_WEIGHTS[c.color ? c.rarity : ARTIFACT_RARITY_MAP[c.rarity]] ?? 0;
        const same = POOL.filter(c => c.color === card.color && weight(c) && (count[c.id] ?? 0) < 4);
        let left = run.random() * same.reduce((sum, c) => sum + weight(c), 0);
        chosen = (same.find(c => (left -= weight(c)) < 0) ?? same[0]).id;
      }
      count[chosen] = (count[chosen] ?? 0) + 1;
      return chosen;
    });
  }

  const difficulty = () => DIFFICULTIES[run.difficulty];

  // -- Meeting somebody ----------------------------------------------------------

  /**
   * Opens the window before a duel. foe: { deck, name, flavor, color, life, tier?, mod? }.
   * context says what the result decides, for finishDuel.
   */
  function challenge(foe, context, canFlee) {
    const price = canFlee ? Math.max(5, foe.tier * 15 + roll(10)) : 0;
    const { you } = run;
    run.fight = { foe, context, price };
    run.window = {
      kind: 'encounter', title: foe.name, color: foe.color,
      lines: [
        foe.flavor,
        ...(foe.mod ? [`${foe.mod.name}. ${foe.mod.desc}`] : []),
        ...(foe.tier && run.magics.includes('orb_of_knowing') ? [`Tier ${foe.tier}`] : []),
        `You have ${you.life} life. They have ${foe.life}.`,
        ...(canFlee ? [] : ["This enemy can't be bought off."]),
      ],
      choices: [
        { id: 'fight', label: 'Fight', tone: 'fight' },
        ...(canFlee ? [
          { id: 'pay', label: `Pay ${price} gold`, off: you.gold < price },
          { id: 'withdraw', label: 'Withdraw', tone: 'leave' },
        ] : []),
      ],
    };
  }

  function meet(enemy) {
    const arch = ARCHETYPES[enemy.archKey];
    const life = difficulty().tierLife[Math.min(enemy.tier - 1, 2)];
    challenge({ deck: enemy.archKey, name: enemy.name, flavor: FLAVOR[arch.strategy], color: enemy.color, life, tier: enemy.tier },
      { type: 'monster' }, !enemy.henchman);
  }

  function startDuel() {
    const { foe } = run.fight;
    run.window = null;
    run.duel = {
      seed: roll(2 ** 31), opponent: foe.deck, opponentLife: foe.life,
      playerDeck: [...run.deck], life: run.you.life, binderIds: [...run.binder], castleMod: foe.mod,
    };
  }

  // -- After a duel --------------------------------------------------------------

  const RESULTS = {
    monster(won) {
      const { foe } = run.fight;
      if (!won) { say('Defeated.', 'bad'); return; }
      const gold = 5 + roll(15);
      run.you.gold += gold;
      const amulet = foe.color === 'R';
      if (amulet) run.you.redAmulets++;
      say(`Victory. You find ${gold} gold${amulet ? ' and a red amulet' : ''}.`, 'good');
      const card = pick(POOL.filter(c => c.color === ARCHETYPES[foe.deck].color));
      const hidden = world.current().tiles.flat().filter(t => t.dungeonData && !t.dungeonData.clued);
      openReward(card, hidden.length ? pick(hidden) : null);
      const dark = world.current().tiles.flat().filter(t => !t.revealed && world.enemyMayStand(t));
      const tier = 1 + roll(2);
      if (dark.length) world.addEnemy(pick(dark), { tier, ...pickMonster(tier, run.random) });
    },
  };

  function openReward(card, dungeon) {
    run.reward = { card, dungeon };
    run.window = {
      kind: 'reward', title: 'Victory', lines: [dungeon ? 'Take the card, or learn where a dungeon lies.' : 'Take your reward.'],
      cards: [{ id: 'card', card: card.id }],
      choices: [
        { id: 'card', label: `Take ${card.name}` },
        ...(dungeon ? [{ id: 'clue', label: `Find ${dungeon.dungeonData.name}` }] : []),
      ],
    };
  }

  // -- Answers -------------------------------------------------------------------

  const CHOICES = {
    encounter: {
      fight: startDuel,
      pay() {
        run.you.gold -= run.fight.price;
        say(`You pay ${run.fight.price} gold and go your way.`);
        run.window = null;
      },
      withdraw() {
        say('You withdraw.');
        run.window = null;
      },
    },
    reward: {
      card() {
        run.binder.push(run.reward.card.id);
        say(`${run.reward.card.name} joins your collection.`, 'good');
        run.window = null;
      },
      clue() {
        const { dungeon } = run.reward;
        dungeon.dungeonData.clued = true;
        world.chart(dungeon);
        run.found.push(world.placeOn(dungeon));
        say(`${dungeon.dungeonData.name} is on your map.`, 'good');
        run.window = null;
      },
    },
  };

  // -- What the host sees --------------------------------------------------------

  function result(met = null) {
    const { you, news, found, window, duel } = run;
    run.news = [];
    run.found = [];
    return JSON.stringify({
      ...world.view(met), you: { ...you, deck: run.deck.length, binder: run.binder.length }, news, found, window, duel,
    });
  }

  const busy = () => Boolean(run.window || run.duel);

  return {
    /** For other src/session code and tests only. */
    current: () => run,
    world,

    /** Starts a journey: { seed, color, difficulty }. Returns the map and the first view. */
    start(setupJson) {
      const { seed, color = 'R', difficulty: level = 'APPRENTICE' } = JSON.parse(setupJson);
      if (!START_GOLD[color] || !DIFFICULTIES[level]) throw new Error(`Unknown start: ${color}, ${level}`);
      world.start(seed);
      const life = DIFFICULTIES[level].startingLife;
      run = {
        random: createSeededRandom(seed ^ 0x1b873593), difficulty: level,
        you: { color, life, maxLife: life, gold: START_GOLD[color], gems: 0, redAmulets: 0 },
        deck: [], binder: [], magics: [], window: null, duel: null, fight: null, reward: null, news: [], found: [],
      };
      run.deck = startingDeck(color, level, seed);
      return JSON.stringify({ ...world.map(), deck: run.deck, view: JSON.parse(result()) });
    },

    /** Lets time pass. See overworld.js for the input. Does nothing while a window is open. */
    pass(slices, inputJson) {
      if (busy()) return result();
      const met = world.pass(slices, JSON.parse(inputJson));
      if (met) meet(met);
      return result(met);
    },

    /** Answers the open window with the id of a choice or a card. */
    choose(id) {
      const { window } = run;
      const offered = window && [...(window.choices ?? []), ...(window.cards ?? [])].find(c => c.id === id && !c.off);
      if (!offered) throw new Error(`Nothing called ${id} can be chosen now.`);
      CHOICES[window.kind][id]();
      return result();
    },

    /** The duel is over: { won, life }. A duel that broke down has no won, and changes nothing. */
    finishDuel(resultJson) {
      if (!run.duel) throw new Error('No duel was started.');
      const { won, life } = JSON.parse(resultJson);
      run.duel = null;
      if (won != null) {
        run.you.life = Math.max(1, life);
        RESULTS[run.fight.context.type](won);
      }
      world.rest();
      return result();
    },
  };
}
