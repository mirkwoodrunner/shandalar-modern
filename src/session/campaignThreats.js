// src/session/campaignThreats.js
// What time and distance do to the player: food, the mages' attacks on towns,
// henchmen. docs/SYSTEMS.md, Section 34.4.

import { HENCHMAN_TABLE, MAGE_NAMES, pickMonster } from '../engine/MapGenerator.js';

/** Rations: what a pack costs and holds, the most one can carry and sets out with, and how long each lasts. */
export const FOOD = { gold: 10, pack: 5, most: 30, start: 10, seconds: 7.5 };
/**
 * Seconds between a mage's rolls for an attack, less for each town they hold, how often one comes,
 * and how long the player has. The web game's own numbers, turned into seconds, lose the campaign
 * within half a minute of walking.
 */
export const ATTACK = { every: 90, sooner: 15, least: 45, chance: 0.55, respond: 15 };
/** Seconds a truce keeps the mages from starting an attack. */
export const TRUCE = 120;
export const HENCHMEN = { after: 40, every: 0.5, chance: 0.04 };
/** More towns lost than this, and Shandalar is lost. */
export const CONQUERED = 0.6;
/** Life a mage loses for each of their creatures the player beats, down to half of what they had. */
export const DRAIN = 2;

const MINIONS = {
  W: ['Holy Crusader', "Serra's Knight"],
  U: ['Tidal Phantom', "Xylos's Agent"],
  B: ['Skeletal Minion', "Mortis's Shade"],
  R: ['Goblin Horde', "Karag's Raider"],
  G: ['Vine Elemental', "Sylvara's Chosen"],
};

export function createThreats(campaign) {
  const { world, roll, pick, say, changed, tilesOf } = campaign;
  const chance = p => campaign.run.random() < p;
  let state;

  const wait = color => Math.max(ATTACK.least, ATTACK.every - ATTACK.sooner * campaign.run.links[color]);

  // On a larger land the walks are longer, so food lasts longer and there is more time to get to a town.
  const foodSeconds = () => FOOD.seconds * world.stretch();
  const respond = () => Math.round(ATTACK.respond * world.stretch());

  function eat(slice) {
    if (!campaign.run.food || !world.current().player.moving) return;
    state.hunger += slice;
    if (state.hunger < foodSeconds()) return;
    state.hunger -= foodSeconds();
    const { you } = campaign.run;
    if (!you.rations) return;
    you.rations--;
    if (!you.rations) say('That was the last of your food. You walk at half speed until you buy more.', 'bad');
  }

  function attack(color) {
    const targets = tilesOf('TOWN').filter(t => !t.manaLink && !state.attacks.some(a => a.tile === t));
    const two = campaign.run.links[color] >= campaign.threshold() - 1;
    for (let i = 0; i < (two ? 2 : 1) && targets.length; i++) {
      const [tile] = targets.splice(roll(targets.length), 1);
      const minion = pick(MINIONS[color]);
      state.attacks.push({ id: state.nextId++, color, minion, tile, left: respond() });
      // The player hears where it is, even if nobody has been there.
      if (!tile.revealed) world.chart(tile);
    }
  }

  /** What the mage of this color has in their castle, after what has been drained from them. */
  function mageLife(color) {
    const full = campaign.bossLife();
    return Math.max(Math.ceil(full / 2), full - DRAIN * (campaign.run.beaten?.[color] ?? 0));
  }

  /** The player has beaten a creature that this mage sent. */
  function beaten(color) {
    if (!campaign.alive().includes(color)) return;
    const before = mageLife(color);
    const count = (campaign.run.beaten ??= {});
    count[color] = (count[color] ?? 0) + 1;
    if (mageLife(color) < before) say(`${MAGE_NAMES[color]} weakens. ${mageLife(color)} life is left to them.`, 'good');
  }

  /** A linked town gives 1 life for as long as no mage holds it. */
  function lend(tile, amount) {
    const { you } = campaign.run;
    you.maxLife += amount;
    you.life = amount > 0 ? you.life + amount : Math.max(1, Math.min(you.life, you.maxLife));
  }

  /** The player has done this town a service. From now on its mana is theirs. */
  function link(tile) {
    if (tile.townData.linked) return;
    tile.townData.linked = true;
    if (!tile.manaLink) lend(tile, 1);
    say(`${tile.townData.name} links its mana to you. 1 more life${tile.manaLink ? ' once it is free' : ''}.`, 'good');
  }

  /** A mage takes hold of a town, by force if nobody defended it. */
  function seize(tile, color, conquered) {
    if (tile.townData.linked && !tile.manaLink) {
      lend(tile, -1);
      say(`Your link to ${tile.townData.name} is cut.`, 'bad');
    }
    tile.manaLink = color;
    tile.townData.conquered = conquered;
    campaign.run.links[color]++;
    campaign.run.seized++;
    changed(tile);
    say(`${MAGE_NAMES[color]} ${conquered ? 'conquers' : 'holds'} ${tile.townData.name}.`, 'bad');
  }

  /** Has Shandalar fallen? */
  function lost() {
    const { links } = campaign.run;
    const mage = campaign.alive().find(c => links[c] >= campaign.threshold());
    if (mage) {
      campaign.finish(false, 'Shandalar falls', `${MAGE_NAMES[mage]} holds ${links[mage]} towns and draws enough mana to rule the plane.`);
      return true;
    }
    const towns = tilesOf('TOWN');
    if (towns.filter(t => t.townData.conquered).length < Math.floor(towns.length * CONQUERED)) return false;
    campaign.finish(false, 'Shandalar falls', "Arzakon's forces have overrun the towns.");
    return true;
  }

  function henchman() {
    const { player, enemies, tiles } = world.current();
    const [px, py] = [Math.floor(player.x), Math.floor(player.y)];
    const near = tiles.flat().filter(t => {
      const far = Math.abs(t.x - px) + Math.abs(t.y - py);
      return far >= 3 && far <= 5 && world.enemyMayStand(t);
    });
    const alive = HENCHMAN_TABLE.filter(h => campaign.alive().includes(h.color));
    if (!alive.length || !near.length || enemies.some(e => e.henchman)) return;
    const { name, archKey, tier } = pick(alive);
    world.addEnemy(pick(near), { name, archKey, tier, henchman: true });
    say(`${name} is hunting you.`, 'bad');
  }

  /** A town is free again. */
  function free(tile) {
    campaign.run.links[tile.manaLink]--;
    tile.manaLink = null;
    tile.townData.conquered = false;
    if (tile.townData.linked) {
      lend(tile, 1);
      say(`Your link to ${tile.townData.name} is whole again.`, 'good');
    }
    changed(tile);
  }

  return {
    foodSeconds,

    begin() {
      state = { hunger: 0, truce: 0, attacks: [], nextId: 0, rolls: {}, hunt: HENCHMEN.after };
      for (const color of campaign.alive()) state.rolls[color] = wait(color) * (0.5 + campaign.run.random());
    },

    /** What a saved campaign needs to know. */
    save: () => state,
    resume(saved) { state = saved; },

    /** The attacks under way, for the host to show. */
    view: () => state.attacks.map(({ id, color, minion, tile, left }) => ({
      id, color, minion, town: tile.townData.name, x: tile.x, y: tile.y, left: Math.max(0, left),
    })),

    /** The living mage whose turn comes first, and in how many seconds, or null. A truce counts. */
    next() {
      const colors = Object.keys(state.rolls);
      if (!colors.length) return null;
      const color = colors.reduce((a, b) => (state.rolls[b] < state.rolls[a] ? b : a));
      return { color, seconds: state.truce + state.rolls[color] };
    },

    on: tile => state.attacks.find(a => a.tile === tile),
    end(attack) { state.attacks = state.attacks.filter(a => a !== attack); },
    seize,
    lost,
    beaten,
    link,
    mageLife,

    free,

    /** The mage closest to winning loses a town. False if none of them holds one. */
    loosen() {
      const { links } = campaign.run;
      const all = tilesOf('TOWN').filter(t => t.manaLink);
      // A defeated mage can't win any more, so their towns come last.
      const living = all.filter(t => campaign.alive().includes(t.manaLink));
      const held = living.length ? living : all;
      if (!held.length) return false;
      const most = Math.max(...held.map(t => links[t.manaLink]));
      const tile = pick(held.filter(t => links[t.manaLink] === most));
      say(`${tile.townData.name} is free of ${MAGE_NAMES[tile.manaLink]}.`, 'good');
      free(tile);
      return true;
    },

    /** The mages start no new attacks for a while. The ones under way go on. */
    truce() {
      state.truce += TRUCE;
      say(`The mages hold back for ${TRUCE / 60} minutes.`, 'good');
    },

    /** A mage is gone, and so are their armies on the way. */
    disband(color) {
      delete state.rolls[color];
      state.attacks = state.attacks.filter(a => a.color !== color);
      world.current().enemies = world.current().enemies.filter(e => !(e.henchman && e.color === color));
    },

    /** Another enemy turns up somewhere nobody has looked yet. */
    newcomer() {
      const dark = world.current().tiles.flat().filter(t => !t.revealed && world.enemyMayStand(t));
      const tier = 1 + roll(2);
      if (dark.length) world.addEnemy(pick(dark), { tier, ...pickMonster(tier, campaign.run.random) });
    },

    /** The player has stepped onto another tile. */
    entered(tile, seen) {
      if (seen) campaign.progress('tiles_revealed', seen);
      return false;
    },

    /** One slice of time. True if it ended the campaign. */
    tick(slice) {
      eat(slice);
      state.truce = Math.max(0, state.truce - slice);
      for (const color of state.truce ? [] : Object.keys(state.rolls)) {
        state.rolls[color] -= slice;
        if (state.rolls[color] > 0) continue;
        state.rolls[color] += wait(color);
        if (chance(ATTACK.chance)) attack(color);
      }
      for (const a of state.attacks) {
        a.left -= slice;
        if (a.left <= 0) seize(a.tile, a.color, true);
      }
      state.attacks = state.attacks.filter(a => a.left > 0);
      state.hunt -= slice;
      if (state.hunt <= 0) {
        state.hunt += HENCHMEN.every;
        if (chance(HENCHMEN.chance)) henchman();
      }
      return lost();
    },
  };
}
