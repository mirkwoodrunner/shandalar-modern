// src/session/duelView.js
// Read-only descriptions of a duel, for hosts that draw it.
//
// duelView() is what a player may see right now. duelEvents() compares the
// states before and after one action and lists what happened, in the order it
// should be shown. Neither resolves rules or changes state. A card keeps its
// iid in every zone, which is what makes the comparison reliable.

import { computeCharacteristics } from '../engine/layers.js';
import { auraCard, blocksOf, hasKw, homesGained, getBF, isBlocked, isCre, isLand, isRevealed, lentCards, numberOn, topIsRevealed, apertureCard } from '../engine/DuelCore.js';
import { dungeonRule } from '../engine/MapGenerator.js';
import { ALL_CARDS, ARCHETYPES, getCardById } from '../data/cards.js';
import { KEYWORDS } from '../data/keywords.js';
import { TOKEN_DB } from '../data/tokens.js';
import { scriptsOf } from '../data/cardScripts.js';
import { hostOf, stakeOf, usableInGraveyard } from './cardSupport.js';

const SIDES = ['p', 'o'];
const COLOR_NAMES = { W: 'white', U: 'blue', B: 'black', R: 'red', G: 'green' };
const KEYWORD_IDS = Object.values(KEYWORDS).map(k => k.id);

/** Which tokens each of these cards makes in code, by card id. A script names its own. */
const MAKES_TOKEN = {
  the_hive: 'wasp', serpent_generator: 'snake_poison', boris_devilboon: 'minor_demon', rukh_egg: 'bird_rukh',
  tetravus: 'tetravite', hazezon_tamar: 'sand_warrior', bottle_of_suleiman: 'djinn_suleiman', necropolis_of_azar: 'spawn_of_azar',
  whimsy: ['wasp', 'djinn_suleiman'], master_of_the_hunt: 'wolves_of_the_hunt', illusionary_mask: 'face_down',
  ophion: 'ophion_zombie',
};

const zoneIsTable = (card, state) => Boolean(getBF(state, card.iid));

/** What the printed text can't say about a permanent: how its luck turned out, and which counters it has. */
function notesOn(card, state) {
  const color = c => COLOR_NAMES[c] ?? 'colorless';
  const given = card.lordAbilityGiven ?? (card.activated?.fromLord && card.activated);
  // Counters that change strength show there already.
  const counters = Object.entries(card.counters ?? {}).filter(([kind, n]) => n > 0 && !/\d/.test(kind));
  return [
    card.echo && card.echoSeenBy !== card.controller && `(Echo ${card.echo.replace(/\d+|[WUBRG]/g, '{$&}')}: still to be paid.)`,
    card.randomMana && !card.landTypeOverride && `(Next: ${color(card.produces?.[0])} mana.)`,
    card.randomProtection && card.protection && `(Protection from ${color(card.protection[0])}.)`,
    ...(isCre(card) ? homesGained(card, state).map(kind => `(${kind}home instead of ${kind.toLowerCase()}walk.)`) : []),
    card.huntsRandomType && `(Chosen type: ${card.chosenType ?? 'none'}.)`,
    card.swampFor?.length > 0 && '(Bog Orcs: a Swamp for now.)',
    card.ophionMark && '(Ophion: the next time it would die, a 2/2 Zombie takes its place.)',
    card.standsInFor && '(Stunt Double: sacrificed at the end of the turn, and the creature it stands in for returns.)',
    card.signals && `(${card.signals.map(iid => getBF(state, iid)?.name).filter(Boolean).join(' and ')} are destroyed if both are tapped.)`,
    card.quieted && "(El Timtor's Tiny Staff: it gives +1/+1 and nothing else.)",
    given && `(${given.description}.)`,
    ...(card.activatedAbilities ?? []).filter(a => a.fromLord).map(a => `(${a.description}.)`), // Slivers
    card.hexesIid && `(It hurts ${{ p: 'you', o: 'the opponent' }[card.hexesIid] ?? getBF(state, card.hexesIid)?.name}.)`,
    card.sleepers === 'number' && `(X is ${card.chosenNumber ?? 0}.)`,
    ...counters.map(([kind, n]) => `(${kind[0]}${kind.slice(1).toLowerCase()} counters: ${n}.)`),
  ].filter(Boolean);
}

const counterName = kind => {
  const strength = /^([PM])(\d)([PM])(\d)$/.exec(kind);
  const sign = letter => (letter === 'P' ? '+' : '-');
  return strength ? `${sign(strength[1])}${strength[2]}/${sign(strength[3])}${strength[4]}` : kind[0] + kind.slice(1).toLowerCase().replace(/_/g, ' ');
};
const countersOn = card => Object.entries(card.counters ?? {}).filter(([, n]) => n > 0);

const signed = n => (n >= 0 ? `+${n}` : `${n}`);
const keywordName = id => KEYWORDS[id].name.toLowerCase();
const strengthAndKeywords = (card, state) => ({
  ...computeCharacteristics(card, state), keywords: KEYWORD_IDS.filter(id => hasKw(card, id, state)),
});

/** The same duel as if this permanent were gone, to see what it gives. Only ever read. */
function without(state, iid) {
  const side = w => ({ ...state[w], bf: state[w].bf.filter(c => c.iid !== iid)
    .map(c => (c.enchantments?.some(e => e.iid === iid) ? { ...c, enchantments: c.enchantments.filter(e => e.iid !== iid) } : c)) });
  return { ...state, p: side('p'), o: side('o') };
}

/** What the other permanents do to this creature, one line for each that does anything. */
function givenBy(card, state) {
  const now = strengthAndKeywords(card, state);
  const printed = card.keywords ?? [];
  if (now.power === card.power && now.toughness === card.toughness && now.keywords.every(k => printed.includes(k)) && printed.every(k => now.keywords.includes(k))) return [];
  const lines = new Map();
  for (const source of SIDES.flatMap(w => state[w].bf)) {
    let change;
    if (source.iid === card.iid) {
      // A Sliver's bonus counts for itself too, and it can't be taken away to see what it does.
      if (!source.lordItself || source.abilitiesLost) continue;
      change = { power: source.mod?.power ?? 0, toughness: source.mod?.toughness ?? 0, gains: source.lordKeywords ?? [], loses: [] };
    } else {
      const bare = without(state, source.iid);
      const then = strengthAndKeywords(getBF(bare, card.iid), bare);
      change = { power: now.power - then.power, toughness: now.toughness - then.toughness,
        gains: now.keywords.filter(k => !then.keywords.includes(k)), loses: then.keywords.filter(k => !now.keywords.includes(k)) };
    }
    const does = [
      ...(change.power || change.toughness ? [`${signed(change.power)}/${signed(change.toughness)}`] : []),
      ...change.gains.map(keywordName),
      ...change.loses.map(k => `no ${keywordName(k)}`),
    ].join(', ');
    if (!does) continue;
    const line = `${source.name}: ${does}`;
    lines.set(line, (lines.get(line) ?? 0) + 1);
  }
  return [...lines].map(([line, n]) => (n > 1 ? `${n} x ${line} each` : line));
}

/** The abilities that another permanent, or a Sliver itself, has given this one, each with whose it is. */
function lentBy(card, state) {
  const lent = [card.lordAbilityGiven ?? (card.activated?.fromLord && card.activated), ...(card.activatedAbilities ?? []).filter(a => a.fromLord)].filter(Boolean);
  const all = SIDES.flatMap(w => state[w].bf);
  return [...new Set(lent.map(a => {
    const from = all.find(c => c.lordSideAbility?.id === a.id) ?? all.find(c => c.lordAbility?.effect === a.effect);
    return from ? `${from.name}: ${a.description}` : a.description;
  }))];
}

/** How long a boost that sits on a permanent lasts, as the engine drops it. */
function lasting(buff) {
  if (buff.scope === 'combat') return 'Until end of combat';
  if (buff.until === 'gone') return 'Permanent effect';
  if (buff.until === 'p') return 'Until your next upkeep';
  if (buff.until === 'o') return "Until your opponent's next upkeep";
  return buff.until ? 'While it lasts' : 'Until end of turn';
}

/** Abilities it has gained for as long as it stays, such as defender from Medusa. No card on the battlefield shows them. */
const gainedForGood = card => (card.eotBuffs ?? []).filter(b => b.until === 'gone').flatMap(b => b.layerDef?.addKeywords ?? []).filter(k => KEYWORDS[k]).map(k => KEYWORDS[k].name);

const capital = text => text && text[0].toUpperCase() + text.slice(1);

/** What an Aura does to its permanent, from its text. `counted` leaves out the numbers and keywords that givenBy has already. */
function auraDoes(aura, counted) {
  const lines = (auraCard(aura).text ?? '').replace(/ ?\([^)]*\)/g, '').split('\n').filter(line => !/^(Enchant |Flash$)/.test(line));
  const rules = lines.filter(line => !/^(\{|When |At the beginning)/.test(line)).join(' ').split(/(?<=\.)\s+/).filter(Boolean);
  const own = rules.filter(rule => /^Enchanted \w+[^s] /.test(rule)).map(rule => rule.replace(/^Enchanted \w+ /, ''));
  const said = own.flatMap(rule => (counted && /^(gets|has|gains) /.test(rule) ? rule.split(/ and (?=can|must|attacks|doesn)/).slice(1) : [rule]));
  return (said.length || counted ? said : lines).map(rule => capital(rule.replace(/\.$/, '').replace(/"([^"]*?)\.?"$|"/, '$1'))).join('. ').replace(':. ', ': ');
}

/** Everything that changes this permanent from what is printed on it, in words. */
function modsOf(card, state) {
  const counters = countersOn(card).map(([kind, n]) => `${n} ${counterName(kind)} counter${n > 1 ? 's' : ''}`);
  const buffs = (card.eotBuffs ?? []).map(b => {
    const does = [
      ...(b.power || b.toughness ? [`${signed(b.power ?? 0)}/${signed(b.toughness ?? 0)}`] : []),
      ...[...(b.keywords ?? []), ...(b.layerDef?.addKeywords ?? [])].filter(k => KEYWORDS[k]).map(keywordName),
    ].join(', ');
    return does && `${lasting(b)}: ${does}`;
  });
  const others = isCre(card) ? givenBy(card, state) : [];
  const auras = (card.enchantments ?? []).filter(e => e.name).map(e => [e.name, auraDoes(e, others.some(line => line.includes(`${e.name}:`)))])
    .filter(([name, does]) => does || !others.some(line => line.includes(`${name}:`))).map(([name, does]) => (does ? `${name}: ${does}` : name));
  return [...counters, ...others, ...lentBy(card, state), ...auras, ...buffs, card.landTypeOverride && `It is a ${card.landTypeOverride} now`].filter(Boolean);
}

/** A printed * counts as 0 until the engine works it out. */
const numeric = strength => (Number.isFinite(strength) ? strength : 0);

/** The side of a two-sided card that doesn't show now, or null. A copy of one has a single side. */
function otherSide(card) {
  if (card.ownCard) return null;
  const face = card.faceId ? getCardById(card.id) : card.back && { ...card, ...card.back, back: undefined };
  return face ? { ...face, iid: card.iid } : null;
}

function cardView(card, state, onBattlefield = false, sides = true) {
  const creature = isCre(card);
  const live = onBattlefield && creature ? computeCharacteristics(card, state) : null;
  const view = {
    iid: card.iid,
    id: card.faceId ?? card.id ?? card.tokenId,
    name: card.name,
    type: card.isToken ? `Token ${card.type}` : card.type,
    subtype: card.subtype ?? '',
    color: card.color ?? '',
    // Nothing is printed on the back.
    cost: card.faceId ? '' : card.cost ?? '',
    text: card.text ?? '',
    // Changed by Negate and its like: the card is painted with this instead of its printed text.
    ...((card.evening || card.printedWords) && getCardById(card.id) && getCardById(card.id).text !== card.text && { reworded: card.text ?? '' }),
    // A token that is a copy of a card has the type line of a token, so it can't share that card's picture.
    ...(card.isToken && getCardById(card.id) && { reworded: card.text ?? '' }),
    land: isLand(card),
    creature,
    power: creature ? numeric(live?.power ?? card.power) : 0,
    toughness: creature ? numeric(live?.toughness ?? card.toughness) : 0,
    basePower: numeric(card.power),
    baseToughness: numeric(card.toughness),
    strength: creature ? `${card.power ?? 0}/${card.toughness ?? 0}` : '',
  };
  const other = sides && otherSide(card);
  if (other) view.other = cardView(other, null, false, false);
  if (!onBattlefield) return view;
  // The engine keeps its attacker list until the turn ends. The fight is over sooner.
  const fighting = state.phase.startsWith('COMBAT') && state.phase !== 'COMBAT_END';
  return {
    ...view,
    text: [view.text, ...notesOn(card, state)].filter(Boolean).join('\n'),
    controller: card.controller,
    tapped: Boolean(card.tapped),
    sick: creature && Boolean(card.summoningSick) && !hasKw(card, KEYWORDS.HASTE.id, state),
    damage: card.damage ?? 0,
    hidden: card.masked && card.controller === 'p' ? cardView(card.ownCard, state) : null,
    regenerating: Boolean(card.regenerating),
    attacking: fighting && state.attackers.includes(card.iid),
    blocking: fighting && card.blocking ? blocksOf(state, card.iid) : [],
    band: fighting && state.attackers.includes(card.iid) ? (card.bandId ?? null) : null,
    // The side of a Raging River: of an attacker the one it took, and of a creature that could block the one it guards.
    river: (creature && (card.riverSide ?? card.riverPile)) || null,
    attachedTo: hostOf(card, state)?.iid ?? card.equipsIid ?? null,
    keywords: creature ? KEYWORD_IDS.filter(id => hasKw(card, id, state)) : [],
    auras: (card.enchantments ?? []).map(e => e.name).filter(Boolean),
    counters: [...countersOn(card).map(([kind, n]) => `${counterName(kind)}${n > 1 ? ` x${n}` : ''}`), ...(card.echo && card.echoSeenBy !== card.controller && zoneIsTable(card, state) ? ['echo'] : [])].join(', '),
    gained: gainedForGood(card),
    mods: modsOf(card, state),
  };
}

/** A card as the host draws it, wherever it is. */
export const faceOf = (card, state) => cardView(card, state);

/** How a card's text speaks of each event, to find the ability that triggered. */
const TRIGGER_WORDS = {
  ON_UPKEEP_START: /upkeep/, ON_DRAW_STEP: /draw step/, ON_DRAW: /draw a card/, ON_END_STEP: /end step/,
  ON_CREATURE_ATTACKS: /attack/, ON_COMBAT_BEGIN: /combat/, ON_COMBAT_END: /end of combat/, ON_ATTACKS_DECLARED: /attack/,
  ON_CREATURE_DIES: /dies|graveyard/, ON_PERMANENT_LEAVES_BF: /graveyard|leaves/,
  ON_DAMAGE_DEALT: /deals? damage/, ON_PLAYER_DAMAGED: /dealt damage|deals? damage/,
  ON_SPELL_CAST: /casts?/, ON_SPELL_RESOLVED: /spell .*resolves/, ON_TAP: /tapped|taps/, ON_ABILITY_ACTIVATED_NO_TAP: /activate/,
};

/** What a trigger on the stack does: the part of the card's text that set it off. */
function triggerText({ card, trigger }) {
  if (trigger.text) return trigger.text;
  const abilities = (card.text ?? '').match(/(?:When|Whenever|At the beginning|At end of)\b[^\n]*/g) ?? [];
  const words = TRIGGER_WORDS[trigger.event];
  const lines = (card.text ?? '').split('\n');
  const text = abilities.find(a => words?.test(a)) ?? abilities[0] ?? lines.find(l => words?.test(l)) ?? lines[0];
  // A token's card has no text.
  return text.replace(/"$/, '') || `${card.name}'s ability triggers.`;
}

const stackView = (item, state) => ({
  id: item.id,
  card: cardView(item.card, state),
  who: item.caster,
  // A counterspell aims at a stack item. Hosts know spells by their card.
  targets: (item.targets ?? []).map(id => state.stack.find(i => i.id === id)?.card.iid ?? id),
  x: /X/.test(item.card.cost ?? '') && !item.isAbility ? item.xVal : null,
  ability: Boolean(item.isAbility),
  trigger: item.trigger ? triggerText(item) : null,
});

/** One face for each different card in these decks, and for the tokens they make, so a host can prepare them before the duel. */
export function deckFaces(keys) {
  const ids = new Set(keys.flatMap(key => ARCHETYPES[key]?.deck ?? key));
  const cards = ALL_CARDS.filter(c => ids.has(c.id));
  const scripted = cards.flatMap(scriptsOf).flatMap(({ steps }) => steps.map(s => s.token));
  const tokens = new Set([...[...ids].flatMap(id => MAKES_TOKEN[id] ?? []), ...scripted]);
  return [...cards, ...cards.map(otherSide).filter(Boolean), ...TOKEN_DB.filter(t => tokens.has(t.tokenId)).map(t => ({ ...t, id: t.tokenId, isToken: true }))]
    .map(c => cardView({ ...c, iid: c.faceId ?? c.id }, null, false, !c.faceId));
}

/** Every deck the host can offer, for a player to pick from. */
export function deckList() {
  // set: the card set it is from.
  return Object.entries(ARCHETYPES).map(([id, a]) => ({ id, name: a.name, color: a.color, set: a.set ?? 'CLASSIC' }));
}

/** Everything the player may see. The opponent's hand is card backs, except for those `shown` to both players. */
export function duelView(state) {
  const rule = state.castleMod ?? dungeonRule({ id: state.dungeonMod });
  // Field of Dreams
  // Temporal Aperture shows the top card too. The player's own lies beside the hand instead, where it is played from.
  const top = w => (w === 'p' && apertureCard(state, 'p') ? null
    : (topIsRevealed(state) || apertureCard(state, w)) && state[w].lib.length ? cardView(state[w].lib[0], state) : null);
  // With Shahrazad, the stakes are those of the duel that all this is in.
  let whole = state;
  while (whole.outerGame) whole = whole.outerGame;
  return {
    turn: state.turn,
    active: state.active,
    phase: state.phase,
    // Or 'draw'.
    winner: state.over ? state.over.winner ?? 'draw' : null,
    // What a castle or a dungeon does to the duel.
    rule: state.outerGame ? { name: 'Subgame', text: `${state.outerGame.subgameOf ?? 'Shahrazad'}: whoever doesn't win the subgame loses half their life in the main game.` }
      : rule && { name: rule.name, text: rule.desc },
    you: {
      life: state.p.life,
      library: state.p.lib.length,
      mana: Object.entries(state.p.mana).map(([color, n]) => color.repeat(n)).join(''),
      hand: state.p.hand.map(c => cardView(c, state)),
      // Mana Beetle can be used from there, so it lies beside the hand.
      // So can what Brainwash or Graveyard Waltz lets the player play from exile.
      graveyard: [...state.p.gy.map(c => (c.graveMana || usableInGraveyard(c) ? { ...cardView(c, state), text: `${c.text}\n(It is in your graveyard.)`, besideHand: true } : cardView(c, state))),
        ...lentCards(state, 'p').map(c => ({ ...cardView({ ...c, controller: 'p' }, state), text: `${c.text ?? ''}\n(${c.fromTop ? 'It is on top of your library, and you can play it without paying its mana cost.' : 'It is in exile, and you can play it.'})`, besideHand: true }))],
      top: top('p'),
    },
    opponent: {
      name: state.oppArch?.name ?? 'Opponent',
      life: state.o.life,
      library: state.o.lib.length,
      hand: state.o.hand.map(c => c.iid),
      shown: state.o.hand.filter(c => isRevealed(c, state, 'o')).map(c => cardView(c, state)),
      graveyard: state.o.gy.map(c => cardView(c, state)),
      top: top('o'),
    },
    battlefield: SIDES.flatMap(w => state[w].bf.map(c => cardView(c, state, true))),
    stack: state.stack.map(item => stackView(item, state)),
    ante: whole.anteEnabled ? {
      yours: stakeOf(whole, 'p').map(c => cardView(c, whole)),
      theirs: stakeOf(whole, 'o').map(c => cardView(c, whole)),
      // Cards with a new owner for good, whoever wins.
      gained: whole.ownershipChanges.filter(c => c.newOwner === 'p').map(c => cardView(c.card, whole)),
      lost: whole.ownershipChanges.filter(c => c.newOwner === 'o').map(c => cardView(c.card, whole)),
    } : null,
  };
}

/** Where every card is: { who, zone, card } by iid. */
export function zonesOf(state) {
  const zones = new Map();
  for (const w of SIDES) {
    for (const zone of ['hand', 'bf', 'gy', 'exile', 'lib']) {
      for (const card of state[w][zone] ?? []) zones.set(card.iid, { who: w, zone, card });
    }
    for (const card of stakeOf(state, w)) zones.set(card.iid, { who: w, zone: 'ante', card });
  }
  for (const item of state.stack) {
    if (!item.isAbility) zones.set(item.card.iid, { who: item.caster, zone: 'stack', card: item.card });
  }
  return zones;
}

/** Log lines added by this action. The log is capped, so match on identity, not length. */
function newLog(prev, next) {
  const last = prev.log[prev.log.length - 1];
  return next.log.slice(next.log.lastIndexOf(last) + 1);
}

/** Damage a spell deals to each creature it hits. Display only: a creature that died keeps no record of it. */
const SPELL_DAMAGE = {
  damage3: item => numberOn(item.card, 0, 3),
  psionicBlast: item => numberOn(item.card, 0, 4),
  damageX: item => numberOn(item.card, 0, item.card.fixedX) ?? item.xVal,
  disintegrate: item => item.xVal,
  drainLife: item => item.xVal,
  earthquake: item => item.xVal,
  hurricane: item => item.xVal,
  ping: () => 1,
  damage1: item => numberOn(item.card, 0, 1),
  triskelionPing: () => 1,
  orcishArtillery: () => 2,
  pestilence: () => 1,
  inferno6: item => numberOn(item.card, 0, 6),
  damage1FlyersAndPlayers: () => 1,
  damageAttackers1: item => numberOn(item.card, 0, 1),
  volcanicEruption: item => item.xVal,
  damage4Any: () => 4,
  damage2Any: () => 2,
  pingCombatant2: () => 2,
  pingCombatant3: () => 3,
  bansheeDrain: item => Math.floor(item.xVal / 2),
  psionicEntity: () => 2,
  ...Object.fromEntries(['damage1AnySelf1', 'cuombajjWitches', 'pingCombatant', 'damage1AttackerOrBlocker', 'damage1Flying'].map(effect => [effect, () => 1])),
};

/**
 * Who was hit, by what, for how much. Creature combat damage comes from the
 * engine's own damage log. Damage to a player, and spell damage, comes from its
 * game log, the only place either is recorded with its source.
 */
function hitEvents(prev, next, resolving) {
  const hits = [];
  // Also when the damage lands on a later action, after the player has divided it.
  const combat = next.phase === 'COMBAT_DAMAGE' && !resolving;
  if (combat) {
    for (const d of next.turnState.damageLog.slice(prev.turnState.damageLog.length)) {
      hits.push({ source: d.sourceId, target: d.targetId, amount: d.amount });
    }
  }
  // An attacker that was blocked only hits the player if it tramples. The log names cards, so two of the same name are told apart by that.
  const [stopped, free] = [true, false].map(is => prev.attackers.filter(iid => isBlocked(prev, iid) === is));
  const unclaimed = combat ? [...free, ...stopped] : [];
  for (const { text } of newLog(prev, next)) {
    const hit = /^([po]) takes (\d+) damage(?: from (.+))?\.$/.exec(text);
    if (!hit) continue;
    // What tramples over is logged as "Name (trample)".
    const name = hit[3]?.replace(/ \(trample\)$/, '');
    const called = unclaimed.filter(iid => prev[prev.active].bf.find(c => c.iid === iid)?.name === name);
    const from = unclaimed.indexOf(hit[3]?.endsWith(' (trample)') ? called.findLast(iid => stopped.includes(iid)) ?? called[0] : called[0]);
    // Upkeep damage names the permanent that dealt it. Mana burn has no card at all.
    const permanent = () => SIDES.flatMap(w => prev[w].bf).find(c => c.name === name)?.iid ?? null;
    const source = from >= 0 ? unclaimed.splice(from, 1)[0] : (resolving?.card.iid ?? permanent());
    hits.push({ source, target: hit[1], amount: Number(hit[2]) });
  }
  if (!combat && resolving) {
    for (const w of SIDES) {
      for (const before of prev[w].bf) {
        const after = next[w].bf.find(c => c.iid === before.iid);
        const killed = !after && !next[w].hand.some(c => c.iid === before.iid) && isCre(before);
        const amount = after
          ? (after.damage ?? 0) - (before.damage ?? 0)
          : killed ? (SPELL_DAMAGE[resolving.card.effect]?.(resolving) ?? 0) : 0;
        if (amount > 0) hits.push({ source: resolving.card.iid, target: before.iid, amount });
      }
    }
  }
  const strikesFirst = iid => {
    const card = SIDES.flatMap(w => prev[w].bf).find(c => c.iid === iid);
    return Boolean(combat && card && hasKw(card, KEYWORDS.FIRST_STRIKE.id, prev));
  };
  return hits
    .filter(h => h.amount > 0)
    .map(h => ({ type: 'hit', ...h, combat, first: strikesFirst(h.source) }))
    .sort((a, b) => Number(b.first) - Number(a.first));
}

/**
 * The coins flipped since `prev`, one event for each time that coins are flipped together. Mana Clash flips one for each
 * player until both come up heads. Everything else that a card flips at once is one throw.
 */
function coinEvents(prev, next) {
  const last = prev.coinFlips?.at(-1)?.n ?? 0;
  const throws = [];
  for (const flip of (next.coinFlips ?? []).filter(f => f.n > last)) {
    const now = throws.at(-1);
    if (now && now[0].name === flip.name && now.length < (flip.heads ? 2 : 8)) now.push(flip);
    else throws.push([flip]);
  }
  const label = ({ who, won, heads }, all) => {
    if (heads) return won ? 'Heads' : 'Tails';
    if (all.filter(f => f.who === who).length > 1) return won ? 'Win' : 'Lose';
    return who === 'p' ? `You ${won ? 'win' : 'lose'} the flip` : `Opponent ${won ? 'wins' : 'loses'} the flip`;
  };
  return throws.map(all => ({ type: 'coins', coins: all.map(f => ({ who: f.who, won: f.won, label: label(f, all) })) }));
}

/** What happened between two states, in the order to show it. */
export function duelEvents(prev, next) {
  const events = [];
  const before = zonesOf(prev);
  const after = zonesOf(next);
  const moved = [...after].filter(([iid, at]) => before.get(iid)?.zone !== at.zone)
    .map(([iid, at]) => ({ iid, from: before.get(iid)?.zone ?? null, ...at }));
  // Tempest Efreet moves a card straight from one hand to the other.
  const handedOver = [...after].filter(([iid, at]) => at.zone === 'hand' && before.get(iid)?.zone === 'hand' && before.get(iid).who !== at.who)
    .map(([iid, at]) => ({ iid, from: 'hand', ...at }));
  const show = (iid) => cardView(after.get(iid)?.card ?? before.get(iid).card, next, after.get(iid)?.zone === 'bf');

  if (next.turn !== prev.turn) events.push({ type: 'turn', who: next.active, turn: next.turn });
  else if (next.phase !== prev.phase) events.push({ type: 'phase', phase: next.phase, who: next.active });

  const tappedNow = (state) => new Map(SIDES.flatMap(w => state[w].bf.map(c => [c.iid, Boolean(c.tapped)])));
  const wasTapped = tappedNow(prev);
  const isTapped = tappedNow(next);
  const flipped = to => [...isTapped].filter(([iid, t]) => wasTapped.has(iid) && t === to && wasTapped.get(iid) !== to).map(([iid]) => iid);
  const newAttackers = next.attackers.filter(iid => !prev.attackers.includes(iid));
  const tapped = flipped(true).filter(iid => !newAttackers.includes(iid));
  if (tapped.length) events.push({ type: 'tap', iids: tapped });

  const added = next.stack.filter(i => !prev.stack.some(p => p.id === i.id));
  for (const item of added.filter(i => !i.trigger)) events.push({ type: 'cast', item: stackView(item, next) });

  // Only the top of the stack resolves. Anything else that left was countered,
  // as was the spell a player was just asked to pay for.
  const top = prev.stack[prev.stack.length - 1];
  const gone = prev.stack.filter(i => !next.stack.some(n => n.id === i.id));
  const resolving = prev.pendingConditionalCounter ? null : (gone.find(i => i === top) ?? null);
  const countered = gone.filter(i => i !== resolving);
  if (resolving) {
    const at = after.get(resolving.card.iid)?.zone;
    events.push({ type: 'resolve', item: stackView(resolving, prev), to: resolving.isAbility ? null : (at ?? 'gone') });
  }
  for (const item of countered) events.push({ type: 'countered', item: stackView(item, prev) });

  if (newAttackers.length) events.push({ type: 'attack', iids: newAttackers });
  const newBlocks = Object.keys(next.blockers).map(iid => [iid, blocksOf(next, iid)]).filter(([iid, at]) => at.some(a => !blocksOf(prev, iid).includes(a)));
  if (newBlocks.length) events.push({ type: 'block', blocks: Object.fromEntries(newBlocks) });

  // What a flip decides comes after the coin has landed.
  events.push(...coinEvents(prev, next));

  // A card with two sides turned over.
  for (const [iid, at] of after) {
    const was = before.get(iid);
    // A copy that turns into a copy of something else has no other side.
    if (at.zone === 'bf' && was?.zone === 'bf' && at.card.faceId !== was.card.faceId && !at.card.ownCard) events.push({ type: 'transform', iid, card: show(iid) });
  }

  // A stolen permanent stays in play but changes sides.
  for (const [iid, at] of after) {
    const was = before.get(iid);
    if (at.zone === 'bf' && was?.zone === 'bf' && was.who !== at.who) events.push({ type: 'control', who: at.who, iid });
  }

  events.push(...hitEvents(prev, next, resolving));

  for (const w of SIDES) {
    if (next[w].life !== prev[w].life) events.push({ type: 'life', who: w, was: prev[w].life, now: next[w].life });
  }

  // Jeweled Bird goes to the stakes, which has an event of its own.
  const leaving = moved.filter(m => m.from === 'bf' && m.zone !== 'ante');
  if (leaving.length) {
    events.push({ type: 'leave', left: leaving.map(m => ({ iid: m.iid, who: before.get(m.iid).who, to: m.zone })) });
  }
  // Tokens and other permanents that stop existing leave no zone behind.
  const vanished = [...before].filter(([iid, at]) => at.zone === 'bf' && !after.has(iid));
  if (vanished.length) {
    events.push({ type: 'leave', left: vanished.map(([iid, at]) => ({ iid, who: at.who, to: 'gone' })) });
  }

  for (const m of moved.filter(x => x.zone === 'bf' && x.iid !== resolving?.card.iid)) {
    events.push({ type: isLand(m.card) && m.from === 'hand' ? 'land' : 'enter', who: m.who, card: show(m.iid), from: m.from });
  }
  const discarded = moved.filter(m => m.from === 'hand' && (m.zone === 'gy' || m.zone === 'exile') && !m.card.faceDown);
  if (discarded.length) events.push({ type: 'discard', who: discarded[0].who, cards: discarded.map(m => show(m.iid)) });
  // Cards that go from a library to its graveyard, or into exile, where everybody sees them.
  for (const w of SIDES) {
    for (const to of ['gy', 'exile']) {
      const milled = moved.filter(m => m.from === 'lib' && m.zone === to && before.get(m.iid).who === w && !m.card.faceDown);
      if (milled.length) events.push({ type: 'mill', who: w, to, cards: milled.map(m => show(m.iid)) });
    }
  }

  const untapped = flipped(false);
  if (untapped.length) events.push({ type: 'untap', iids: untapped });

  const strength = (state, w, iid) => {
    const card = state[w].bf.find(c => c.iid === iid);
    if (!card || !isCre(card)) return null;
    const { power, toughness } = computeCharacteristics(card, state);
    return { power, toughness, flying: hasKw(card, KEYWORDS.FLYING.id, state) };
  };
  for (const w of SIDES) {
    for (const { iid } of next[w].bf) {
      const a = strength(prev, w, iid);
      const b = strength(next, w, iid);
      if (a && b && (a.power !== b.power || a.toughness !== b.toughness || a.flying !== b.flying)) {
        events.push({ type: 'stats', iid, ...b, up: b.power + b.toughness > a.power + a.toughness || (b.flying && !a.flying) });
      }
    }
  }

  // A stake is there for everyone to see.
  for (const m of moved.filter(x => x.zone === 'ante')) events.push({ type: 'ante', who: m.who, card: show(m.iid), from: m.from });

  for (const m of [...moved.filter(x => x.zone === 'hand'), ...handedOver]) {
    // Never reveal which card the opponent drew, unless both players see their hand.
    const seen = m.who === 'p' || isRevealed(m.card, next, 'o');
    events.push({ type: 'draw', who: m.who, iid: m.iid, card: seen ? show(m.iid) : null, from: m.from });
  }
  // Triggers come after what set them off: a creature is on the battlefield before Soul Warden triggers.
  for (const item of added.filter(i => i.trigger)) events.push({ type: 'cast', item: stackView(item, next) });
  if (next.over && !prev.over) events.push({ type: 'over', winner: next.over.winner ?? 'draw' });
  return events;
}
