/**
 * @module-tag engine
 */
// Cards that need more from the player than a target: what the duel asks, when it
// stops for them, and that every card it accepts can really be played.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ALL_CARDS } from '../../data/cards.js';
import { spellTargets, unsupportedCards } from '../cardSupport.js';
import { createDuelFlow } from '../duelFlow.js';
import { createDuelHost } from '../duelHost.js';
import { deckFaces, duelView } from '../duelView.js';

let host;
let flow;
let made;

const byId = id => ALL_CARDS.find(c => c.id === id);
/** A real card. Its iid is its id, with a number from the second copy on. */
function card(id, controller = 'p', over = {}) {
  made[id] = (made[id] ?? 0) + 1;
  return {
    ...byId(id), iid: made[id] > 1 ? `${id}${made[id]}` : id, controller, tapped: false, summoningSick: false, damage: 0,
    counters: { ...byId(id).etbCounters }, enchantments: [], eotBuffs: [], ...over,
  };
}
const cards = (ids, controller) => ids.map(id => (typeof id === 'string' ? card(id, controller) : id));
const lands = (id, n, controller) => cards(Array(n).fill(id), controller);

const act = action => JSON.parse(flow.act(JSON.stringify(action)));
function untilAsked() {
  const events = [];
  for (;;) {
    const step = JSON.parse(flow.next());
    events.push(...step.events);
    if (step.waiting) return { ...step.waiting, view: step.view, events };
  }
}
const play = (iid, more = {}) => { act({ type: 'play', iid, ...more }); return untilAsked(); };
const choose = id => { act({ type: 'choose', id }); return untilAsked(); };
const pass = () => { act({ type: 'pass' }); return untilAsked(); };

/** Sets the board and plays on to the next question. */
function start({ p = {}, o = {}, ...rest } = {}) {
  const s = host.current();
  const side = (w, { bf = [], hand = [], gy = [], ...more }) => ({
    ...s[w], bf: cards(bf, w), hand: cards(hand, w), gy: cards(gy, w), life: 20, ...more,
  });
  host.apply({
    type: 'DEBUG_SET_ACTIVE',
    patch: { phase: 'MAIN_1', active: 'p', landsPlayed: 0, ...rest, p: side('p', p), o: side('o', o) },
  });
  return untilAsked();
}
const now = () => host.current();
/** Who was dealt how much. */
const damageIn = events => events.filter(e => e.type === 'hit').map(e => [e.target, e.amount]);
const inPlay = iid => [...now().p.bf, ...now().o.bf].find(c => c.iid === iid);
const offer = (asked, iid) => asked.playable.find(o => o.iid === iid);
const labels = asked => asked.options.map(o => o.label);

beforeEach(() => {
  made = {};
  host = createDuelHost();
  flow = createDuelFlow(host);
  flow.begin(JSON.stringify({ seed: 7, playerArchetype: 'RED_BURN', opponent: 'WHITE_WEENIE' }));
  untilAsked();
  act({ type: 'keep' });
});
afterEach(() => host.end());

describe('@engine Card support', () => {
  it('refuses only ante cards, and none with ante', () => {
    const refused = ante => ALL_CARDS.filter(c => unsupportedCards([c], ante).length).map(c => c.id);
    expect(refused(false)).toEqual(ALL_CARDS.filter(c => c.anteOnly).map(c => c.id));
    expect(refused(true)).toEqual([]);
  });

  describe('paying', () => {
    it('leaves lands that make no mana alone', () => {
      expect(offer(start({ p: { bf: ['maze_of_ith', 'safe_haven'], hand: ['sol_ring'] } }), 'sol_ring')).toBeUndefined();
    });

    it("counts everything a land's tap makes", () => {
      const growth = { name: 'Wild Growth', iid: 'growth', mod: { wildGrowth: true } };
      const forest = card('forest', 'p', { enchantments: [growth] });
      expect(offer(start({ p: { bf: [forest], hand: ['grizzly_bears'] } }), 'grizzly_bears')).toBeDefined();
      play('grizzly_bears');
      expect(inPlay('grizzly_bears')).toBeDefined();
      expect(now().p.life).toBe(20);
    });

    it('taps an Evil Presence land for black only', () => {
      const asked = start({ p: { bf: [card('forest', 'p', { landTypeOverride: 'Swamp' })], hand: ['llanowar_elves', 'dark_ritual'] } });
      expect(asked.playable.map(o => o.iid)).toEqual(['dark_ritual']);
    });

    it("uses Fellwar Stone for a color of the opponent's", () => {
      const asked = start({ p: { bf: ['fellwar_stone'], hand: ['lightning_bolt', 'swords_to_plowshares'] }, o: { bf: ['mountain'] } });
      expect(offer(asked, 'lightning_bolt')).toBeDefined();
      expect(offer(asked, 'swords_to_plowshares')).toBeUndefined();
    });

    it('takes mana that costs life only when told to', () => {
      const asked = start({ p: { bf: ['elves_of_deep_shadow'], hand: ['dark_ritual'] } });
      expect(asked.playable).toEqual([expect.objectContaining({ iid: 'elves_of_deep_shadow', kind: 'mana' })]);
      play('elves_of_deep_shadow');
      expect(now().p.life).toBe(19);
      expect(now().p.mana.B).toBe(1);
    });

    it('turns life into mana with Channel, and shows it as one loss', () => {
      start({ p: { bf: lands('forest', 2), hand: ['channel'] } });
      const asked = play('channel');
      expect(asked.title).toMatch(/^Channel/);
      expect(asked.options).toHaveLength(20);
      act({ type: 'choose', id: '7' });
      const { events, view } = untilAsked();
      expect(events.filter(e => ['hit', 'life'].includes(e.type))).toEqual([]);
      expect(view.you.mana).toBe('CCCCCCC');
      expect(now().p.life).toBe(13);
    });
  });

  describe('aiming', () => {
    it("hits a permanent even while that permanent's ability is on the stack", () => {
      const asked = start({ p: { bf: lands('plains', 2), hand: ['disenchant'] }, o: { bf: ['rod_of_ruin', ...lands('island', 3, 'o')] } });
      expect(offer(asked, 'disenchant').targets).toEqual(['rod_of_ruin']);
      act({ type: 'endTurn' });
      const s = now();
      host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { phase: 'END', active: 'o', o: { ...s.o, mana: { ...s.o.mana, C: 3 } } } });
      host.apply({ type: 'ACTIVATE_ABILITY', who: 'o', iid: 'rod_of_ruin', tgt: 'p' });
      expect(untilAsked().kind).toBe('reply');
      play('disenchant', { target: 'rod_of_ruin' });
      expect(inPlay('rod_of_ruin')).toBeUndefined();
    });

    it("sets Detonate's X by itself", () => {
      const asked = start({ p: { bf: lands('mountain', 3), hand: ['detonate'] }, o: { bf: ['sol_ring', 'jayemdae_tome', 'mox_pearl'] } });
      expect(offer(asked, 'detonate')).toMatchObject({ targets: ['sol_ring'], maxX: null });
      play('detonate', { target: 'sol_ring' });
      expect(inPlay('sol_ring')).toBeUndefined();
      expect(now().o.life).toBe(19);
    });

    it('asks which word Magical Hack puts in', () => {
      start({ p: { bf: lands('island', 1), hand: ['magical_hack'] }, o: { bf: ['shanodin_dryads'] } });
      const asked = play('magical_hack', { target: 'shanodin_dryads' });
      expect(labels(asked)).toEqual(['Plainswalk', 'Islandwalk', 'Swampwalk', 'Mountainwalk', 'Cancel']);
      choose('MOUNTAINWALK');
      expect(inPlay('shanodin_dryads').keywords).toContain('MOUNTAINWALK');
    });

    it('lets Pyramids do either of its two things, by what it is aimed at', () => {
      const aura = card('wild_growth', 'o', { enchantedLandIid: 'forest' });
      const forest = card('forest', 'o', { enchantments: [{ iid: 'wild_growth', name: 'Wild Growth', mod: { wildGrowth: true } }] });
      const asked = start({ p: { bf: ['pyramids', ...lands('plains', 2)] }, o: { bf: [forest, aura] } });
      expect(offer(asked, 'pyramids').targets).toContain('wild_growth');
    });
  });

  describe('what a card costs besides mana', () => {
    it('asks what to sacrifice, and can be called off', () => {
      start({ p: { bf: ['swamp', 'grizzly_bears', 'hill_giant'], hand: ['sacrifice'] } });
      expect(labels(play('sacrifice'))).toEqual(['Grizzly Bears', 'Hill Giant', 'Cancel']);
      expect(choose('cancel').kind).toBe('main');
      expect([inPlay('swamp').tapped, now().p.hand]).toEqual([false, [expect.objectContaining({ iid: 'sacrifice' })]]);
      play('sacrifice');
      const { view } = choose('hill_giant');
      expect(inPlay('hill_giant')).toBeUndefined();
      expect(view.you.mana).toBe('BBBB');
    });

    it('asks what to sacrifice for an ability', () => {
      start({ p: { bf: ['fallen_angel', 'grizzly_bears', 'hill_giant'] } });
      const asked = play('fallen_angel');
      expect([asked.title, labels(asked)]).toEqual(['Fallen Angel: choose a creature to sacrifice', ['Grizzly Bears', 'Hill Giant', 'Fallen Angel', 'Cancel']]);
      choose('cancel');
      expect(now().p.bf).toHaveLength(3);
      play('fallen_angel');
      choose('hill_giant');
      expect(now().p.bf.map(c => c.iid)).toEqual(['fallen_angel', 'grizzly_bears']);
    });

    it('walks through Transmute Artifact', () => {
      const lib = cards(['forest', 'jayemdae_tome', 'sol_ring'], 'p');
      start({ p: { bf: ['mox_pearl', ...lands('island', 6)], hand: ['transmute_artifact'], lib } });
      expect(play('transmute_artifact').title).toBe('Transmute Artifact: choose an artifact to sacrifice');
      expect(choose('mox_pearl').options.map(o => o.id).sort()).toEqual(['', 'jayemdae_tome', 'sol_ring']);
      expect(labels(choose('jayemdae_tome'))).toEqual(['Pay 4', 'Put it in your graveyard']);
      choose('pay');
      expect(inPlay('jayemdae_tome')).toBeDefined();
    });
  });

  describe('a little life for a little mana', () => {
    it.each([
      ['wooden_sphere', 'forest', 'grizzly_bears'], ['ivory_cup', 'plains', 'pearled_unicorn'], ['crystal_rod', 'island', 'merfolk_of_the_pearl_trident'],
      ['iron_star', 'mountain', 'gray_ogre'], ['throne_of_bone', 'swamp', 'scathe_zombies'],
    ])('%s offers 1 life for {1}, for a spell of its color only', (sphere, land, spell) => {
      start({ p: { bf: [sphere, ...lands(land, 5)], hand: [spell, 'sol_ring'] } });
      expect(play('sol_ring').kind).toBe('main');
      expect(play(spell)).toMatchObject({ kind: 'choice', title: byId(sphere).name, options: [{ label: 'Pay 1: gain 1 life' }, { label: 'Decline' }] });
      choose('pay');
      expect(now().p.life).toBe(21);
      expect(inPlay(spell)).toBeDefined();
    });

    it('does not mention it when there is no mana to spare', () => {
      start({ p: { bf: ['wooden_sphere', ...lands('forest', 2)], hand: ['grizzly_bears'] } });
      expect(play('grizzly_bears').kind).toBe('main');
    });

    it("offers it for the opponent's spells too", () => {
      start({ p: { bf: ['ivory_cup', 'forest'] }, o: { hand: ['savannah_lions'], bf: ['plains'] } });
      act({ type: 'endTurn' });
      const asked = untilAsked();
      expect(asked).toMatchObject({ kind: 'choice', title: 'Ivory Cup' });
      choose('pay');
      expect(now().p.life).toBe(21);
      expect(inPlay('savannah_lions')).toBeDefined();
    });

    it('has the opponent pay for Iron Star, but not with the mana that another card in their hand needs', () => {
      const life = (mountains, ...hand) => {
        start({ active: 'o', o: { bf: ['iron_star', ...lands('mountain', mountains)], hand: ['gray_ogre', ...hand] } });
        return now().o.life;
      };
      expect([life(4), life(3), life(5, 'goblin_balloon_brigade', 'goblin_balloon_brigade')]).toEqual([21, 20, 20]);
    });

    it('pays for Soul Net when a creature dies', () => {
      start({ p: { bf: ['soul_net', ...lands('mountain', 2)], hand: ['lightning_bolt'] }, o: { bf: ['grizzly_bears'] } });
      const asked = play('lightning_bolt', { target: 'grizzly_bears' });
      expect(asked).toMatchObject({ title: 'Soul Net', options: [{ label: 'Pay 1: gain 1 life' }, { label: 'Decline' }] });
      choose('pay');
      expect(now().p.life).toBe(21);
    });
  });

  describe('looking at cards', () => {
    it("shows the opponent's hand for Glasses of Urza", () => {
      start({ p: { bf: ['glasses_of_urza'] }, o: { hand: ['hill_giant', 'forest'] } });
      const asked = play('glasses_of_urza', { target: 'o' });
      expect(asked).toMatchObject({ title: "Your opponent's hand" });
      expect(asked.options.map(o => o.card.id)).toEqual(['hill_giant', 'forest']);
      expect(choose('forest').kind).toBe('main');
    });

    it("draws the chosen card with Aladdin's Lamp", () => {
      const lib = cards(['forest', 'hill_giant', 'sol_ring', 'island'], 'p');
      const bf = ['aladdinss_lamp', ...lands('mountain', 3)];
      const asked = start({ turn: 3, phase: 'UPKEEP', p: { bf, lib } });
      expect(asked).toMatchObject({ kind: 'reply' });
      const pick = play('aladdinss_lamp', { x: 3 });
      expect(pick.options.map(o => o.id)).toEqual(['forest', 'hill_giant', 'sol_ring']);
      choose('hill_giant');
      expect(now().p.hand.map(c => c.iid)).toEqual(['hill_giant']);
    });

    it("fetches a card from the binder with Ring of Ma'ruf", () => {
      const asked = start({ turn: 3, phase: 'UPKEEP', p: { bf: ['ring_of_maruf', ...lands('mountain', 5)], binderIds: ['shivan_dragon', 'forest'] } });
      expect(asked.kind).toBe('reply');
      const pick = play('ring_of_maruf');
      expect(pick.options.map(o => o.id).sort()).toEqual(['forest', 'shivan_dragon']);
      choose('shivan_dragon');
      expect(now().p.hand.map(c => c.id)).toContain('shivan_dragon');
    });
  });

  describe('fighting', () => {
    const toAttack = position => { start(position); act({ type: 'toCombat' }); return untilAsked(); };

    it('asks which side of the Raging River each attacker takes', () => {
      toAttack({ p: { bf: ['raging_river', 'grizzly_bears', 'hill_giant'] }, o: { bf: ['wall_of_stone', 'pearled_unicorn'] } });
      act({ type: 'attack', iids: ['grizzly_bears', 'hill_giant'] });
      expect(untilAsked().title).toBe('Raging River: choose the side on which Grizzly Bears attacks');
      expect(choose('left').title).toBe('Raging River: choose the side on which Hill Giant attacks');
      act({ type: 'choose', id: 'right' });
      expect([inPlay('grizzly_bears').riverSide, inPlay('hill_giant').riverSide]).toEqual(['left', 'right']);
      expect(now().pendingRiverSides).toBeNull();
    });

    it('makes the AI guard both sides of the Raging River, whatever else it has', () => {
      toAttack({ p: { bf: ['raging_river', 'hill_giant'] }, o: { bf: ['wall_of_stone', 'pearled_unicorn', 'grizzly_bears', 'savannah_lions', ...lands('plains', 5)] } });
      act({ type: 'attack', iids: ['hill_giant'] });
      untilAsked();
      const piles = ['wall_of_stone', 'pearled_unicorn', 'grizzly_bears', 'savannah_lions'].map(iid => inPlay(iid).riverPile);
      expect([piles.filter(p => p === 'left').length, piles.filter(p => p === 'right').length]).toEqual([2, 2]);
    });

    describe('when the AI attacks across its Raging River', () => {
      const cross = (mine, theirs = ['hill_giant', 'grizzly_bears']) => {
        start({ p: { bf: mine }, o: { bf: ['raging_river', ...theirs] } });
        host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { active: 'o', phase: 'COMBAT_ATTACKERS', priorityWindow: false } });
        for (const iid of theirs) host.apply({ type: 'DECLARE_ATTACKER', iid });
        host.apply({ type: 'ADVANCE_PHASE' });
        return untilAsked();
      };
      const pile = iid => inPlay(iid).riverPile;

      it('asks the player to divide their creatures, and the AI picks the sides', () => {
        const asked = cross(['wall_of_stone', 'forest', 'serra_angel', 'pearled_unicorn']);
        expect([asked.kind, asked.title, labels(asked)]).toEqual(['choice', 'Raging River: choose a pile for Wall of Stone', ['Left pile, with no creatures', 'Right pile, with no creatures']]);
        const next = choose('left');
        expect([next.title, labels(next)]).toEqual(['Raging River: choose a pile for Pearled Unicorn', ['Left pile, with Wall of Stone', 'Right pile, with no creatures']]);
        const blocking = choose('right');
        expect([pile('wall_of_stone'), pile('pearled_unicorn'), pile('serra_angel')]).toEqual(['left', 'right', undefined]);
        expect([now().pendingRiverDivide, now().pendingRiverSides]).toEqual([null, null]);
        // Each of them only blocks on its side, and the Angel flies.
        const at = side => ['hill_giant', 'grizzly_bears'].filter(iid => inPlay(iid).riverSide === side);
        const shown = iid => duelView(now()).battlefield.find(c => c.iid === iid).river;
        for (const side of ['left', 'right']) for (const iid of at(side)) expect(shown(iid)).toBe(side);
        expect(['wall_of_stone', 'pearled_unicorn', 'serra_angel', 'forest'].map(shown)).toEqual(['left', 'right', null, null]);
        expect(blocking.blocks).toEqual({ wall_of_stone: at('left'), pearled_unicorn: at('right'), serra_angel: expect.arrayContaining([...at('left'), ...at('right')]) });
      });

      it('asks nothing of a player without creatures on the ground', () => {
        cross(['forest', 'serra_angel']);
        expect([now().pendingRiverDivide, now().pendingRiverSides]).toEqual([null, null]);
        expect(inPlay('hill_giant').riverSide).toBeDefined();
      });
    });

    it('lets only those attack that the engine would let', () => {
      const bf = ['goblin_rock_sled', 'grizzly_bears', card('hill_giant', 'p', { cantAttackTurn: 99 })];
      expect(toAttack({ p: { bf }, o: { bf: ['forest'] } }).attackers).toEqual(['grizzly_bears']);
    });

    it('offers a Circle of Protection only against its own color', () => {
      const fight = attacker => {
        made = {};
        return start({
          active: 'o', phase: 'COMBAT_AFTER_ATTACKERS', attackers: [attacker], blockers: {},
          p: { bf: ['circle_of_protection_white', 'plains'] }, o: { bf: [attacker] },
        });
      };
      expect(fight('hill_giant')).toMatchObject({ kind: 'main' });
      expect(fight('savannah_lions')).toMatchObject({ kind: 'reply' });
      play('circle_of_protection_white');
      expect(now().p.life).toBe(20);
    });
  });

  describe('at the start of a turn', () => {
    const upkeep = p => start({ phase: 'END', active: 'o', p });

    it.each([
      ['cosmic_horror', 3, 'swamp', 'Cosmic Horror: you may pay its upkeep cost', 'DECLINE', 13],
      ['cosmic_horror', 6, 'swamp', 'Cosmic Horror: you may pay its upkeep cost', 'PAY', 20],
      ['yawgmoth_demon', 0, 'swamp', null, null, 18],
    ])('%s with %i lands', (id, n, land, title, answer, life) => {
      const asked = upkeep({ bf: [id, ...lands(land, n)] });
      if (title && asked.kind === 'choice') {
        expect(asked.title).toBe(title);
        choose(answer);
      }
      expect(now().p.life).toBe(life);
    });

    it.each([
      ['stasis', 'U', 'island'], ['conversion', 'WW', 'plains'], ['junun_efreet', 'BB', 'swamp'],
      ['forethought_amulet', '3', 'swamp'], ['demonic_hordes', 'BBB', 'swamp'],
    ])('taps lands to keep %s for %s', (id, cost, land) => {
      const asked = upkeep({ bf: [id, ...lands(land, 3)] });
      expect(labels(asked)[0]).toBe(`Pay ${cost}`);
      choose('PAY');
      expect(inPlay(id)).toMatchObject({ tapped: false });
      expect(now().p.life).toBe(20);
      expect(now().p.bf.filter(c => c.tapped)).toHaveLength(Number(cost) || cost.length);
    });

    it('loses what the player refuses to pay for', () => {
      upkeep({ bf: ['stasis', ...lands('island', 1)] });
      choose('DECLINE');
      expect(inPlay('stasis')).toBeUndefined();
    });

    it('untaps blue creatures under Magnetic Mountain for what the player can pay', () => {
      const tapped = { tapped: true };
      const asked = upkeep({ bf: ['magnetic_mountain', card('merfolk_of_the_pearl_trident', 'p', tapped), card('phantom_monster', 'p', tapped), ...lands('mountain', 5)] });
      expect(labels(asked)).toEqual(['None', '1 for 4 mana']);
      choose('1');
      expect(now().p.bf.filter(c => c.color === 'U' && !c.tapped)).toHaveLength(1);
    });

    it('has a face for the tokens that scripts make', () => {
      expect(deckFaces(['verdant_force', 'field_of_souls', 'pegasus_refuge', 'tooth_and_claw']).map(c => c.id)).toEqual(expect.arrayContaining(['saproling', 'spirit', 'pegasus', 'carnivore']));
    });

    it('turns Tetravus counters into tokens the host has a face for', () => {
      const asked = upkeep({ bf: ['tetravus'] });
      expect(asked.title).toBe('Choose how many +1/+1 counters to remove to create Tetravites');
      const { view } = choose('2');
      const tokens = view.battlefield.filter(c => c.id === 'tetravite');
      expect(tokens).toHaveLength(2);
      expect(deckFaces(['tetravus']).map(f => f.id)).toEqual(['tetravus', 'tetravite']);
    });

    it('stops in the upkeep for what can only be done there', () => {
      expect(upkeep({ bf: ['life_chisel', 'grizzly_bears'] })).toMatchObject({ kind: 'reply', view: { phase: 'UPKEEP', active: 'p' } });
      expect(upkeep({ bf: ['life_chisel'] }).kind).toBe('main');
    });

    it('lets a Vesuvan Doppelganger change its mind', () => {
      start({ p: { bf: lands('island', 5), hand: ['vesuvan_doppelganger'] }, o: { bf: ['grizzly_bears', 'serra_angel'] } });
      play('vesuvan_doppelganger', { target: 'grizzly_bears' });
      expect(inPlay('vesuvan_doppelganger').name).toBe('Grizzly Bears');
      const s = now();
      host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { phase: 'END', active: 'o', o: { ...s.o, hand: [] } } });
      expect(untilAsked()).toMatchObject({ title: 'Grizzly Bears: choose a creature to copy' });
      choose('serra_angel');
      expect(inPlay('vesuvan_doppelganger').name).toBe('Serra Angel');
    });
  });

  describe('cards that need a special moment', () => {
    it('makes up for artifact damage with Reverse Polarity at the end of the turn', () => {
      const hurt = { damageBySourceType: { p: { artifact: 3 } }, damageTakenThisTurn: { p: 3 } };
      const { turnState } = now();
      expect(start({ p: { bf: lands('plains', 2), hand: ['reverse_polarity'] } }).playable).toEqual([]);
      const asked = start({
        active: 'o', phase: 'END', turnState: { ...turnState, ...hurt }, p: { life: 10, bf: lands('plains', 2), hand: ['reverse_polarity'] },
      });
      expect(asked.kind).toBe('reply');
      play('reverse_polarity2');
      expect(now().p.life).toBe(16);
    });

    it('aims Merfolk Assassin at islandwalk, tapped or not', () => {
      const asked = start({ p: { bf: ['merfolk_assassin'] }, o: { bf: ['segovian_leviathan', 'hill_giant'] } });
      expect(offer(asked, 'merfolk_assassin').targets).toEqual(['segovian_leviathan']);
    });

    it('offers Simulacrum only after damage', () => {
      const { turnState } = now();
      const p = () => ({ life: 10, bf: [...lands('swamp', 2), 'hill_giant'], hand: ['simulacrum'] });
      expect(start({ p: p() }).playable).toEqual([]);
      made = {};
      const asked = start({ p: p(), turnState: { ...turnState, damageTakenThisTurn: { p: 2 } } });
      expect(offer(asked, 'simulacrum').targets).toEqual(['hill_giant']);
      play('simulacrum', { target: 'hill_giant' });
      expect(now().p.life).toBe(12);
    });

    it.each(['power_leak', 'feedback'])('puts %s on an enchantment', id => {
      const asked = start({ p: { bf: lands('island', 3), hand: [id] }, o: { bf: ['castle', 'grizzly_bears'] } });
      expect(offer(asked, id).targets).toEqual(['castle']);
      play(id, { target: 'castle' });
      expect(inPlay('castle').enchantments).toHaveLength(1);
    });

    it('lets a blocking Wall kill its attacker with Glyph of Destruction', () => {
      const asked = start({
        active: 'o', phase: 'COMBAT_AFTER_BLOCKERS', attackers: ['hill_giant'], blockers: { wall_of_wood: 'hill_giant' },
        p: { bf: [card('wall_of_wood', 'p', { blocking: 'hill_giant' }), 'mountain'], hand: ['glyph_of_destruction'] }, o: { bf: ['hill_giant'] },
      });
      expect(offer(asked, 'glyph_of_destruction').targets).toEqual(['wall_of_wood']);
      play('glyph_of_destruction', { target: 'wall_of_wood' });
      expect([inPlay('hill_giant'), now().p.life]).toEqual([undefined, 20]);
    });

    it('counters a creature with Remove Soul', () => {
      start({ p: { bf: lands('island', 2), hand: ['remove_soul'] }, o: { bf: ['plains'], hand: ['savannah_lions'] } });
      act({ type: 'endTurn' });
      expect(untilAsked().playable).toEqual([expect.objectContaining({ iid: 'remove_soul', targets: ['savannah_lions'] })]);
      play('remove_soul', { target: 'savannah_lions' });
      expect(inPlay('savannah_lions')).toBeUndefined();
    });
  });

  // Cards that used to be refused because the engine got them wrong.
  describe('as printed', () => {
    const strength = (view, iid) => { const c = view.battlefield.find(x => x.iid === iid); return `${c.power}/${c.toughness}`; };
    const names = zone => zone.map(c => c.id);
    /** The opponent's turn, with these creatures of theirs already attacking. */
    const attacked = (attackers, { p, o = {}, ...rest }) => start({
      active: 'o', phase: 'COMBAT_AFTER_ATTACKERS', attackers, ...rest, p, o: { ...o, bf: [...(o.bf ?? []), ...attackers.map(id => card(id, 'o', { tapped: true, attacking: true }))] },
    });
    /** The opponent has cast this. */
    const facing = (id, target, sides) => {
      const spell = card(id, 'o');
      return start({ ...sides, active: 'o', stack: [{ id: `s-${id}`, card: spell, caster: 'o', targets: target ? [target] : [], xVal: 1 }] });
    };
    /** Ends the turn, and returns the next question of a later one. */
    const endOfTurn = () => { act({ type: 'endTurn' }); return untilAsked(); };

    it('Arena: your creature fights one the opponent picks', () => {
      const asked = start({ p: { bf: ['arena', ...lands('plains', 3), 'hill_giant', 'savannah_lions'] }, o: { bf: ['grizzly_bears', 'ornithopter'] } });
      expect(offer(asked, 'arena').targets.sort()).toEqual(['hill_giant', 'savannah_lions']);
      play('arena', { target: 'hill_giant' });
      expect([inPlay('hill_giant').tapped, inPlay('hill_giant').damage, names(now().o.gy), inPlay('grizzly_bears').tapped]).toEqual([true, 0, ['ornithopter'], false]);
    });

    it('Ashes to Ashes: exiles two nonartifact creatures for 5 damage', () => {
      const asked = start({ p: { bf: lands('swamp', 3), hand: ['ashes_to_ashes'] }, o: { bf: ['hill_giant', 'grizzly_bears', 'ornithopter'] } });
      expect(offer(asked, 'ashes_to_ashes').targets).toEqual(['hill_giant', 'grizzly_bears']);
      expect(labels(play('ashes_to_ashes', { target: 'hill_giant' }))).toEqual(['Grizzly Bears', 'Cancel']);
      choose('grizzly_bears');
      expect([names(now().o.exile), names(now().o.bf), now().p.life]).toEqual([['hill_giant', 'grizzly_bears'], ['ornithopter'], 15]);
    });

    it('Ashes to Ashes: needs two targets', () => {
      expect(offer(start({ p: { bf: lands('swamp', 3), hand: ['ashes_to_ashes'] }, o: { bf: ['hill_giant'] } }), 'ashes_to_ashes')).toBeUndefined();
    });

    it("Ashnod's Altar: turns a creature into two mana at once", () => {
      start({ p: { bf: ['ashnods_altar', 'grizzly_bears'], hand: ['sol_ring'] } });
      play('ashnods_altar');
      const asked = choose('grizzly_bears');
      expect([now().p.mana.C, inPlay('grizzly_bears'), Boolean(inPlay('ashnods_altar')), now().stack.length]).toEqual([2, undefined, true, 0]);
      expect(asked.kind).toBe('main');
    });

    it('Atog: eats an artifact and grows until end of turn', () => {
      start({ p: { bf: ['atog', 'sol_ring'] } });
      play('atog');
      const { view } = choose('sol_ring');
      expect([strength(view, 'atog'), inPlay('sol_ring')]).toEqual(['3/4', undefined]);
      expect(strength(endOfTurn().view, 'atog')).toBe('1/2');
    });

    it('Bazaar of Baghdad: draws two, then asks which three to discard', () => {
      start({ p: { bf: ['bazaar_of_baghdad'], hand: ['giant_growth', 'hill_giant'] } });
      const asked = play('bazaar_of_baghdad');
      expect([asked.kind, asked.count, now().p.hand.length]).toEqual(['discard', 3, 4]);
      const [growth, , ...drawn] = now().p.hand.map(c => c.iid);
      act({ type: 'discard', iids: [growth, ...drawn] });
      expect(names(now().p.hand)).toEqual(['hill_giant']);
    });

    it('Jalum Tome: draws one, then asks which to discard', () => {
      start({ p: { bf: ['jalum_tome', ...lands('plains', 2)], hand: ['giant_growth'] } });
      expect(play('jalum_tome')).toMatchObject({ kind: 'discard', count: 1 });
      act({ type: 'discard', iids: ['giant_growth'] });
      expect([names(now().p.gy), now().p.hand.length]).toEqual([['giant_growth'], 1]);
    });

    it.each([
      ['deathgrip', 'swamp', 'grizzly_bears', 'savannah_lions', 0],
      ['lifeforce', 'forest', 'black_knight', 'savannah_lions', 0],
      ['stromgald_cabal', 'swamp', 'savannah_lions', 'grizzly_bears', 1],
    ])('%s: counters a spell of its color, and nothing else', (id, land, spell, other, life) => {
      expect(facing(spell, null, { p: { bf: [id, ...lands(land, 2)] } }).playable).toEqual([expect.objectContaining({ iid: id, targets: [spell] })]);
      play(id, { target: spell });
      expect([inPlay(spell), names(now().o.gy), now().p.life]).toEqual([undefined, [spell], 20 - life]);
      made = {};
      facing(other, null, { p: { bf: [id, ...lands(land, 2)] } });
      expect(inPlay(other)).toBeDefined();
    });

    it('Desert: hits an attacker once the fight is over', () => {
      let asked = attacked(['savannah_lions'], { p: { bf: ['desert'] } });
      expect([now().phase, asked.playable]).toEqual(['COMBAT_END', [expect.objectContaining({ iid: 'desert', targets: ['savannah_lions'] })]]);
      asked = play('desert', { target: 'savannah_lions' });
      expect([names(now().o.gy), now().p.life]).toEqual([['savannah_lions'], 18]);
    });

    it('Fork: copies your own spell and aims the copy elsewhere', () => {
      start({ p: { bf: lands('mountain', 3), hand: ['lightning_bolt', 'fork'] }, o: { bf: ['hill_giant'] } });
      const reply = play('lightning_bolt', { target: 'o' });
      expect(offer(reply, 'fork').targets).toEqual(['lightning_bolt']);
      const asked = play('fork', { target: 'lightning_bolt' });
      expect(labels(asked)).toEqual(['Keep the same target', 'You', 'Hill Giant']);
      choose('hill_giant');
      expect([inPlay('hill_giant'), now().o.life, names(now().p.gy).sort()]).toEqual([undefined, 17, ['fork', 'lightning_bolt']]);
    });

    it("Fork: turns the opponent's spell back on them", () => {
      facing('lightning_bolt', 'p', { p: { bf: lands('mountain', 2), hand: ['fork'] } });
      play('fork', { target: 'lightning_bolt' });
      choose('o');
      expect([now().p.life, now().o.life]).toEqual([17, 17]);
    });

    it("Fork: counters the opponent's counterspell with a copy of it", () => {
      const bolt = card('lightning_bolt');
      const counter = card('counterspell', 'o');
      start({
        p: { bf: lands('mountain', 2), hand: ['fork'] },
        stack: [{ id: 's1', card: bolt, caster: 'p', targets: ['o'], xVal: 1 }, { id: 's2', card: counter, caster: 'o', targets: ['s1'], xVal: 1 }],
      });
      play('fork', { target: 'counterspell' });
      choose('counterspell');
      expect([now().o.life, names(now().o.gy)]).toEqual([17, ['counterspell']]);
    });

    it('Howl from Beyond and Jump wear off', () => {
      start({ p: { bf: [...lands('swamp', 3), 'island', 'grizzly_bears'], hand: ['howl_from_beyond', 'jump'] } });
      play('howl_from_beyond', { target: 'grizzly_bears', x: 2 });
      const { view } = play('jump', { target: 'grizzly_bears' });
      expect([strength(view, 'grizzly_bears'), view.battlefield.find(c => c.iid === 'grizzly_bears').keywords]).toEqual(['4/2', ['FLYING']]);
      const later = endOfTurn().view;
      expect([strength(later, 'grizzly_bears'), later.battlefield.find(c => c.iid === 'grizzly_bears').keywords]).toEqual(['2/2', []]);
    });

    describe('Island Sanctuary', () => {
      const draw = () => start({ turn: 3, phase: 'UPKEEP', p: { bf: ['island_sanctuary'] }, o: { bf: ['hill_giant', 'serra_angel'] } });
      it('asks before it takes the draw', () => {
        expect(draw().title).toBe('Island Sanctuary: you may skip your draw');
        choose('DRAW');
        expect([now().p.hand.length, Boolean(now().p.islandSanctuaryProtected)]).toEqual([1, false]);
      });
      it('lets only flyers attack until your next turn', () => {
        draw();
        choose('SKIP');
        expect(now().p.hand.length).toBe(0);
        act({ type: 'endTurn' });
        for (let asked = untilAsked(); asked.kind !== 'choice';) asked = asked.kind === 'block' ? (act({ type: 'block', blocks: {} }), untilAsked()) : pass();
        expect([now().p.life, now().active]).toEqual([16, 'p']);
      });
    });

    it('Ivory Guardians: grow while the opponent has a red permanent', () => {
      const asked = start({ p: { bf: lands('mountain', 1).concat('ivory_guardians'), hand: ['lightning_bolt'] }, o: { bf: ['hill_giant'] } });
      expect([strength(asked.view, 'ivory_guardians'), offer(asked, 'lightning_bolt').targets.includes('ivory_guardians')]).toEqual(['4/4', false]);
      expect(strength(play('lightning_bolt', { target: 'hill_giant' }).view, 'ivory_guardians')).toBe('3/3');
    });

    it('Jade Statue: attacks as a 3/6 and is an artifact again afterwards', () => {
      const asked = start({ p: { bf: ['jade_statue', ...lands('plains', 2)] } });
      expect([asked.canAttack, offer(asked, 'jade_statue')]).toEqual([true, undefined]);
      act({ type: 'toCombat' });
      expect(offer(untilAsked(), 'jade_statue')).toBeDefined();
      const fight = play('jade_statue');
      expect([fight.kind, strength(fight.view, 'jade_statue')]).toEqual(['attack', '3/6']);
      act({ type: 'attack', iids: ['jade_statue'] });
      const { view, kind } = untilAsked();
      expect([kind, now().o.life, view.battlefield.find(c => c.iid === 'jade_statue').creature]).toEqual(['main', 17, false]);
    });

    it('Jade Statue: blocks, and stays out of it when it came this turn', () => {
      attacked(['hill_giant'], { p: { bf: ['jade_statue', ...lands('plains', 2)] } });
      expect(play('jade_statue')).toMatchObject({ kind: 'block', blocks: { jade_statue: ['hill_giant'] } });
      made = {};
      expect(start({ active: 'p', phase: 'MAIN_1', attackers: [], p: { bf: [card('jade_statue', 'p', { summoningSick: true }), ...lands('plains', 2)] } }).canAttack).toBe(false);
    });

    it("Lifetap: gains life for the opponent's Forests only", () => {
      start({ p: { bf: ['lifetap', 'forest'], hand: ['giant_growth', 'icy_manipulator'] }, o: { bf: ['forest', 'island'] } });
      host.apply({ type: 'TAP_LAND', who: 'p', iid: 'forest', mana: 'G' });
      expect(now().p.life).toBe(20);
      host.apply({ type: 'TAP_LAND', who: 'o', iid: 'island', mana: 'U' });
      expect(now().p.life).toBe(20);
      host.apply({ type: 'TAP_LAND', who: 'o', iid: 'forest2', mana: 'G' });
      untilAsked(); // It resolves from the stack.
      expect(now().p.life).toBe(21);
    });

    it('Mightstone: strengthens attackers on either side', () => {
      start({ p: { bf: ['mightstone', 'grizzly_bears'] } });
      act({ type: 'toCombat' });
      expect(strength(untilAsked().view, 'grizzly_bears')).toBe('2/2');
      act({ type: 'attack', iids: ['grizzly_bears'] });
      untilAsked();
      expect(now().o.life).toBe(17);
      made = {};
      attacked(['hill_giant'], { p: { bf: ['mightstone'] } });
      expect(now().p.life).toBe(16);
    });

    describe("Mishra's Factory", () => {
      it('attacks as a 2/2 and is only a land again next turn', () => {
        let asked = start({ p: { bf: ['mishrass_factory', 'plains'] } });
        expect(asked.canAttack).toBe(false);
        asked = play('mishrass_factory');
        expect([asked.canAttack, strength(asked.view, 'mishrass_factory'), inPlay('plains').tapped]).toEqual([true, '2/2', true]);
        act({ type: 'toCombat' });
        untilAsked();
        act({ type: 'attack', iids: ['mishrass_factory'] });
        untilAsked();
        expect(now().o.life).toBe(18);
        expect(endOfTurn().view.battlefield.find(c => c.iid === 'mishrass_factory')).toMatchObject({ creature: false, land: true });
      });
      it('blocks, and another one makes it bigger', () => {
        attacked(['hill_giant'], { p: { bf: ['mishrass_factory', 'mishrass_factory', 'plains'] } });
        expect(play('mishrass_factory')).toMatchObject({ kind: 'reply' });
        expect(pass()).toMatchObject({ kind: 'block', blocks: { mishrass_factory: ['hill_giant'] } });
        act({ type: 'block', blocks: { mishrass_factory: 'hill_giant' } });
        const asked = untilAsked();
        expect(offer(asked, 'mishrass_factory2').targets).toEqual(['mishrass_factory']);
        expect(strength(play('mishrass_factory2', { target: 'mishrass_factory' }).view, 'mishrass_factory')).toBe('3/3');
        // The blocker could tap for itself as well.
        pass();
        expect(names(now().o.gy)).toEqual(['hill_giant']);
      });
    });

    it('Natural Selection: puts the top three back in any order, or shuffles', () => {
      const cast = () => { start({ p: { bf: ['forest'], hand: ['natural_selection'], lib: cards(['swamp', 'plains', 'island', 'mountain'], 'p') } }); return play('natural_selection', { target: 'p' }); };
      expect(labels(cast())).toEqual(['Swamp', 'Plains', 'Island', 'Shuffle the library']);
      expect(labels(choose('island'))).toEqual(['Swamp', 'Plains']);
      choose('plains');
      expect(names(now().p.lib)).toEqual(['island', 'plains', 'swamp', 'mountain']);
      made = {};
      cast();
      choose('SHUFFLE');
      expect(names(now().p.lib).sort()).toEqual(['island', 'mountain', 'plains', 'swamp']);
    });

    it.each([[true, 15], [false, 20]])("Siren's Call: cast %s, the player ends the turn on %i life", (cast, life) => {
      // Neither would walk into the Angel by itself. The Lions weren't there when the turn began.
      let next = start({ active: 'o', phase: 'UPKEEP', p: { bf: [...lands('island', 1), 'serra_angel'], hand: ['sirenss_call'] }, o: { bf: ['grizzly_bears', 'wall_of_wood', 'hill_giant', card('savannah_lions', 'o', { summoningSick: true })] } });
      if (cast) next = play('sirenss_call');
      for (let i = 0; i < 12 && now().active === 'o'; i++) {
        if (next.kind === 'block') { act({ type: 'block', blocks: {} }); next = untilAsked(); } else if (next.kind === 'reply') next = pass(); else break;
      }
      expect([now().active, now().p.life, names(now().o.gy)]).toEqual(['p', life, []]);
    });

    it("Siren's Call: destroys what could not attack, except Walls and new arrivals", () => {
      start({ active: 'o', phase: 'UPKEEP', p: { bf: [...lands('island', 1), 'moat'], hand: ['sirenss_call'] }, o: { bf: ['grizzly_bears', 'wall_of_wood', card('savannah_lions', 'o', { summoningSick: true })] } });
      let next = play('sirenss_call');
      for (let i = 0; i < 12 && now().active === 'o' && next.kind === 'reply'; i++) next = pass();
      expect(names(now().o.gy)).toEqual(['grizzly_bears']);
    });

    it.each([
      ['blue_elemental_blast', 'island', 'hill_giant'], ['red_elemental_blast', 'mountain', 'phantom_monster'],
    ])('%s: the spell it counters goes to the graveyard', (id, land, spell) => {
      expect(offer(facing(spell, null, { p: { bf: lands(land, 1), hand: [id] } }), id).targets).toEqual([spell]);
      play(id, { target: spell });
      expect([inPlay(spell), names(now().o.gy)]).toEqual([undefined, [spell]]);
    });

    it('Demonic Hordes: costs a land of the other side\'s choice', () => {
      const asked = start({ phase: 'END', active: 'o', p: { bf: ['demonic_hordes', 'swamp', 'swamp', 'swamp', 'forest'] } });
      expect(labels(asked)).toEqual(['Pay BBB', "Tap them and sacrifice a land of your opponent's choice"]);
      choose('DECLINE');
      expect([names(now().p.gy), inPlay('demonic_hordes').tapped, now().p.life]).toEqual([['forest'], true, 20]);
      made = {};
      const picks = start({ phase: 'UNTAP', active: 'o', o: { bf: ['demonic_hordes', 'swamp', 'forest'] } });
      expect([picks.title, labels(picks)]).toEqual(['Demonic Hordes: choose a land for your opponent to sacrifice', ['Swamp', 'Forest']]);
      choose('swamp');
      expect(now().o.gy.map(c => c.id)).toContain('swamp');
    });

    it('Clone may copy a creature with a Blue Ward, but Unsummon can\'t aim at it', () => {
      const angel = card('serra_angel', 'o', { enchantments: [{ iid: 'ward', name: 'Blue Ward', mod: { protection: ['U'] }, controller: 'o' }] });
      const asked = start({ p: { bf: lands('island', 5), hand: ['clone', 'unsummon'] }, o: { bf: [angel, 'grizzly_bears'] } });
      expect(offer(asked, 'clone').targets).toContain('serra_angel');
      expect(offer(asked, 'unsummon').targets).toEqual(['grizzly_bears']);
      play('clone', { target: 'serra_angel' });
      expect(inPlay('clone').name).toBe('Serra Angel');
    });

    it('Gem Bazaar: pays with the color it shows, then draws another', () => {
      const asked = start({ p: { bf: [card('gem_bazaar', 'p', { produces: ['G'] })], hand: ['llanowar_elves', 'savannah_lions'] } });
      expect(asked.view.battlefield.find(c => c.id === 'gem_bazaar').text).toMatch(/\(Next: green mana\.\)$/);
      expect([Boolean(offer(asked, 'llanowar_elves')), Boolean(offer(asked, 'savannah_lions'))]).toEqual([true, false]);
      play('llanowar_elves');
      expect([Boolean(inPlay('llanowar_elves')), inPlay('gem_bazaar').tapped]).toEqual([true, true]);
      expect('WUBRG').toContain(inPlay('gem_bazaar').produces[0]);
    });

    it('Elephant Graveyard: makes mana, or saves an Elephant', () => {
      const asked = start({ p: { bf: ['elephant_graveyard', 'war_mammoth', 'grizzly_bears'], hand: ['sol_ring'] }, o: { bf: ['hill_giant'] } });
      expect(offer(asked, 'elephant_graveyard').targets).toEqual(['war_mammoth']);
      play('elephant_graveyard', { target: 'war_mammoth' });
      expect([inPlay('war_mammoth').regenerating, inPlay('elephant_graveyard').tapped]).toEqual([true, true]);
      made = {};
      expect(offer(start({ p: { bf: ['elephant_graveyard'], hand: ['sol_ring'] } }), 'sol_ring')).toBeTruthy();
    });

    describe('Nettling Imp', () => {
      const goad = (creature, over) => {
        const asked = start({ active: 'o', phase: 'UPKEEP', p: { bf: ['nettling_imp', 'serra_angel'] }, o: { bf: [card(creature, 'o', over), 'wall_of_wood', card('savannah_lions', 'o', { summoningSick: true })] } });
        expect(offer(asked, 'nettling_imp').targets).toEqual([creature]);
        let next = play('nettling_imp', { target: creature });
        const seen = { attacked: false };
        for (let i = 0; i < 12 && now().active === 'o'; i++) {
          seen.attacked ||= now().attackers.includes(creature);
          if (next.kind === 'block') { act({ type: 'block', blocks: {} }); next = untilAsked(); } else if (next.kind === 'reply') next = pass(); else break;
        }
        return seen;
      };
      it('makes a creature attack', () => {
        expect(goad('grizzly_bears').attacked).toBe(true);
        expect([Boolean(inPlay('grizzly_bears')), now().p.life]).toEqual([true, 18]);
      });
      it('destroys one that could not', () => {
        goad('grizzly_bears', { cantAttackTurn: 999 });
        expect(names(now().o.gy)).toContain('grizzly_bears');
      });
    });

    describe('Old Man of the Sea', () => {
      const steal = () => {
        const asked = start({ p: { bf: ['old_man_of_the_sea'] }, o: { bf: ['grizzly_bears', 'hill_giant'] } });
        expect(offer(asked, 'old_man_of_the_sea').targets).toEqual(['grizzly_bears']);
        play('old_man_of_the_sea', { target: 'grizzly_bears' });
        expect(inPlay('grizzly_bears').controller).toBe('p');
        // To the player's next untap step.
        host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { active: 'o', phase: 'END' } });
        act({ type: 'endTurn' });
        return untilAsked();
      };
      it('keeps what he took for as long as he stays tapped', () => {
        expect(steal()).toMatchObject({ kind: 'choice', title: 'You may untap Old Man of the Sea' });
        choose('DECLINE');
        expect([inPlay('grizzly_bears').controller, inPlay('old_man_of_the_sea').tapped]).toEqual(['p', true]);
      });
      it('gives it back when he untaps', () => {
        steal();
        choose('UNTAP');
        expect([inPlay('grizzly_bears').controller, inPlay('old_man_of_the_sea').tapped]).toEqual(['o', false]);
      });
    });

    it('Samite Healer: prevents 1 damage', () => {
      facing('lightning_bolt', 'p', { p: { bf: ['samite_healer'] } });
      play('samite_healer', { target: 'p' });
      expect(now().p.life).toBe(18);
    });

    it('Shield Wall: helps every creature of yours until end of turn', () => {
      start({ p: { bf: [...lands('plains', 2), 'grizzly_bears'], hand: ['shield_wall'] }, o: { bf: ['hill_giant'] } });
      const { view } = play('shield_wall');
      expect([strength(view, 'grizzly_bears'), strength(view, 'hill_giant')]).toEqual(['2/4', '3/3']);
      expect(strength(endOfTurn().view, 'grizzly_bears')).toBe('2/2');
    });

    it('Sleight of Mind: rewrites what a protection says, and not the color', () => {
      const asked = start({ p: { bf: ['island', 'swamp', 'swamp'], hand: ['sleight_of_mind', 'terror'] }, o: { bf: ['white_knight', 'grizzly_bears'] } });
      expect([offer(asked, 'sleight_of_mind').targets, offer(asked, 'terror').targets]).toEqual([['white_knight'], ['grizzly_bears']]);
      expect(play('sleight_of_mind', { target: 'white_knight' })).toMatchObject({ title: 'Black becomes' });
      const after = choose('R');
      expect([inPlay('white_knight').color, offer(after, 'terror').targets]).toEqual(['W', ['white_knight', 'grizzly_bears']]);
    });

    it('Sleight of Mind: changes what Deathgrip counters', () => {
      start({ p: { bf: ['deathgrip', 'island', ...lands('swamp', 2)], hand: ['sleight_of_mind'] } });
      play('sleight_of_mind', { target: 'deathgrip' });
      choose('W');
      expect(facing('savannah_lions', null, { p: { bf: [inPlay('deathgrip'), ...lands('swamp', 2)] } }).playable).toEqual([expect.objectContaining({ iid: 'deathgrip' })]);
    });

    describe('Time Vault', () => {
      it('earns a turn, and asks before it takes one away', () => {
        start({ p: { bf: ['time_vault'] } });
        play('time_vault');
        act({ type: 'endTurn' });
        const { turn } = now();
        expect(untilAsked()).toMatchObject({ kind: 'choice', title: 'Time Vault: you may skip your turn to untap it' });
        choose('TAKE');
        expect([now().active, now().turn, inPlay('time_vault').tapped]).toEqual(['p', turn + 1, true]);
      });
      it('untaps for a skipped turn', () => {
        start({ turn: 2, active: 'o', phase: 'END', p: { bf: [card('time_vault', 'p', { tapped: true })] } });
        choose('SKIP');
        // Turn 3 is the one skipped, and turn 4 is the opponent's.
        expect([now().turn, now().active, inPlay('time_vault').tapped]).toEqual([5, 'p', false]);
      });
    });

    it('Uncle Istvan: takes nothing from creatures', () => {
      start({ active: 'o', phase: 'COMBAT_BLOCKERS', attackers: ['hill_giant'], p: { bf: ['uncle_istvan'] }, o: { bf: [card('hill_giant', 'o', { tapped: true })] } });
      act({ type: 'block', blocks: { uncle_istvan: 'hill_giant' } });
      expect(damageIn(untilAsked().events)).toEqual([['hill_giant', 1]]);
      expect(Boolean(inPlay('uncle_istvan'))).toBe(true);
    });

    describe('the last cards to get their rules', () => {
      /**
       * Makes every random choice from here on take the first of its options, or the second one.
       * Coins land on a win or a loss. The numbers still differ a little, because ids are made from them.
       */
      const luck = (good) => {
        let n = 0;
        vi.spyOn(Math, 'random').mockImplementation(() => { n += 1; return (good ? 0.99 : 0) + n * 1e-6; });
      };
      afterEach(() => vi.restoreAllMocks());

      /** The player's upkeep comes next. */
      const upkeep = ({ p, o }) => start({ turn: 2, active: 'o', phase: 'END', p, o });
      const text = (view, iid) => view.battlefield.find(c => c.iid === iid).text;
      const life = () => [now().p.life, now().o.life];
      const attack = (...iids) => { act({ type: 'toCombat' }); untilAsked(); act({ type: 'attack', iids }); return untilAsked(); };

      it('Fasting: asks whether to skip the draw', () => {
        const fast = () => { made = {}; return start({ turn: 3, phase: 'UPKEEP', p: { bf: ['fasting'] } }); };
        expect(fast().kind).toBe('choice');
        choose('SKIP');
        expect([now().p.life, now().p.hand.length, Boolean(inPlay('fasting'))]).toEqual([22, 0, true]);
        fast();
        choose('DRAW');
        expect([now().p.life, now().p.hand.length, inPlay('fasting')]).toEqual([20, 1, undefined]);
      });

      it('The Abyss: the player picks one of the creatures it can target', () => {
        const asked = upkeep({ p: { bf: ['hill_giant', 'black_knight', 'white_knight', 'ornithopter'] }, o: { bf: ['the_abyss'] } });
        // White Knight has protection from black.
        expect([asked.title, labels(asked)]).toEqual(['The Abyss: choose one of your creatures to be destroyed', ['Hill Giant', 'Black Knight']]);
        choose('hill_giant');
        expect(names(now().p.gy)).toEqual(['hill_giant']);
      });
      it('The Abyss: Disenchant can destroy it', () => {
        const asked = start({ p: { bf: lands('plains', 2), hand: ['disenchant'] }, o: { bf: ['the_abyss'] } });
        expect(offer(asked, 'disenchant').targets).toEqual(['the_abyss']);
      });

      it('Pirate Ship: needs Islands on both sides', () => {
        const sail = (mine, theirs) => { made = {}; return start({ p: { bf: ['pirate_ship', mine] }, o: { bf: [theirs] } }); };
        expect(sail('island', 'plains').canAttack).toBe(false);
        expect(sail('island', 'island').canAttack).toBe(true);
        made = {};
        start({ p: { bf: ['pirate_ship'] } });
        endOfTurn();
        expect(names(now().p.gy)).toEqual(['pirate_ship']);
      });

      it('Giant Turtle: rests for a turn after it attacks', () => {
        start({ turn: 2, p: { bf: ['giant_turtle'] } });
        attack('giant_turtle');
        expect(now().o.life).toBe(18);
        expect(endOfTurn().canAttack).toBe(false);
        expect(endOfTurn().canAttack).toBe(true);
      });

      it('Stone Giant: whatever it throws dies at the end of the turn', () => {
        start({ turn: 2, p: { bf: ['stone_giant', 'grizzly_bears'] } });
        const { view } = play('stone_giant', { target: 'grizzly_bears' });
        expect(view.battlefield.find(c => c.iid === 'grizzly_bears').keywords).toContain('FLYING');
        endOfTurn();
        expect(names(now().p.gy)).toEqual(['grizzly_bears']);
      });

      it("Crumble: the artifact's controller gains the life", () => {
        start({ p: { bf: ['forest'], hand: ['crumble'] }, o: { bf: ['icy_manipulator'] } });
        play('crumble', { target: 'icy_manipulator' });
        expect([life(), names(now().o.gy)]).toEqual([[20, 24], ['icy_manipulator']]);
      });

      it('Twiddle: taps what is untapped, and untaps what is tapped', () => {
        start({ p: { bf: [card('hill_giant', 'p', { tapped: true }), ...lands('island', 2)], hand: ['twiddle', 'twiddle'] }, o: { bf: ['grizzly_bears'] } });
        play('twiddle', { target: 'hill_giant' });
        play('twiddle2', { target: 'grizzly_bears' });
        expect([inPlay('hill_giant').tapped, inPlay('grizzly_bears').tapped]).toEqual([false, true]);
      });

      it('Healing Salve: gains life or prevents damage', () => {
        const salve = target => { made = {}; start({ p: { bf: ['plains', 'hill_giant'], hand: ['healing_salve'] } }); return play('healing_salve', { target }); };
        expect(labels(salve('p'))).toEqual(['Gain 3 life', 'Prevent the next 3 damage']);
        choose('gain');
        expect(life()).toEqual([23, 20]);
        salve('p');
        choose('prevent');
        expect([life(), now().p.damageShield]).toEqual([[20, 20], 3]);
        salve('hill_giant');
        expect(inPlay('hill_giant').damageShield).toBe(3);
      });

      it('Stream of Life: either player can gain the life', () => {
        const stream = target => { made = {}; start({ p: { bf: lands('forest', 4), hand: ['stream_of_life'] } }); play('stream_of_life', { target, x: 3 }); return life(); };
        expect([stream('p'), stream('o')]).toEqual([[23, 20], [20, 23]]);
      });

      it('Guardian Angel: asks to prevent more once it has resolved', () => {
        facing('lightning_bolt', 'p', { p: { bf: lands('plains', 5), hand: ['guardian_angel'] } });
        const asked = play('guardian_angel', { target: 'p', x: 1 });
        expect([asked.title, labels(asked)]).toEqual(['Guardian Angel: you may prevent more damage to you', ['No', 'Pay 1 to prevent 1', 'Pay 2 to prevent 2', 'Pay 3 to prevent 3']]);
        choose('1');
        // One from the spell, one paid for, one that gets through.
        expect(now().p.life).toBe(19);
      });
      it('Guardian Angel: asks before combat damage too', () => {
        attacked(['hill_giant'], { p: { bf: [...lands('plains', 5), 'grizzly_bears'], hand: ['guardian_angel'] } });
        act({ type: 'block', blocks: { grizzly_bears: 'hill_giant' } });
        expect(untilAsked().kind).toBe('reply');
        expect(play('guardian_angel', { target: 'grizzly_bears', x: 1 }).title).toBe('Guardian Angel: you may prevent more damage to Grizzly Bears');
        choose('1');
        expect([Boolean(inPlay('grizzly_bears')), now().p.life]).toEqual([true, 20]);
      });

      it('Elder Land Wurm: can only attack once it has blocked', () => {
        const wurm = card('elder_land_wurm');
        expect(start({ p: { bf: [wurm] } }).canAttack).toBe(false);
        start({ turn: 3, active: 'o', phase: 'COMBAT_BLOCKERS', attackers: ['grizzly_bears'], p: { bf: [wurm] }, o: { bf: [card('grizzly_bears', 'o', { tapped: true })] } });
        act({ type: 'block', blocks: { elder_land_wurm: 'grizzly_bears' } });
        const asked = untilAsked();
        expect([asked.kind, asked.canAttack]).toEqual(['main', true]);
        expect(asked.view.battlefield.find(c => c.id === 'elder_land_wurm').keywords).toEqual(['TRAMPLE']);
      });

      it('Instill Energy: untaps its creature once each turn', () => {
        const asked = start({ turn: 2, p: { bf: [card('hill_giant', 'p', { summoningSick: true }), 'forest'], hand: ['instill_energy'] } });
        expect([asked.canAttack, play('instill_energy', { target: 'hill_giant' }).canAttack]).toEqual([false, true]);
        attack('hill_giant');
        expect(inPlay('hill_giant').tapped).toBe(true);
        const again = play('instill_energy');
        expect([inPlay('hill_giant').tapped, offer(again, 'instill_energy')]).toEqual([false, undefined]);
      });

      it('Apprentice Wizard: turns blue mana into three', () => {
        start({ p: { bf: ['apprentice_wizard', 'island'], hand: ['jayemdae_tome'] } });
        play('apprentice_wizard');
        expect([now().p.mana.C, now().p.mana.U, now().stack.length]).toEqual([3, 0, 0]);
      });

      it('Celestial Prism: asks for a color', () => {
        start({ p: { bf: ['celestial_prism', ...lands('plains', 2)], hand: ['lightning_bolt'] } });
        expect(play('celestial_prism').title).toBe('Choose a color for the mana');
        expect(offer(choose('R'), 'lightning_bolt')).toBeDefined();
        expect(now().p.mana.R).toBe(1);
      });

      it.each([['white', 'W'], ['blue', 'U'], ['black', 'B'], ['red', 'R'], ['green', 'G']])('%s Mana Battery: stores mana and gives it back', (name, color) => {
        const id = `${name}_mana_battery`;
        start({ p: { bf: [id] } });
        play(id);
        expect([now().p.mana[color], inPlay(id).tapped]).toEqual([1, true]);
        endOfTurn();
        made = {};
        start({ turn: 2, p: { bf: [id, ...lands('plains', 2)] } });
        expect(labels(play(id))).toEqual(['Put a charge counter on it', 'Take mana from it', 'Cancel']);
        const { view } = choose('0');
        expect([inPlay(id).counters.CHARGE, inPlay(id).tapped]).toEqual([1, true]);
        expect(text(view, id)).toMatch(/\(Charge counters: 1\.\)$/);
        made = {};
        start({ p: { bf: [card(id, 'p', { counters: { CHARGE: 2 } })] } });
        // Without two mana there is only one thing to do with it.
        expect(labels(play(id))).toEqual([color, color.repeat(2), color.repeat(3), 'Cancel']);
        choose('2');
        expect([now().p.mana[color], inPlay(id).counters.CHARGE, inPlay(id).tapped]).toEqual([2, 1, true]);
      });

      it('Dwarven Warriors: a weak creature gets through', () => {
        const asked = start({ p: { bf: ['dwarven_warriors', 'grizzly_bears', 'hill_giant'] }, o: { bf: ['ornithopter'] } });
        expect(offer(asked, 'dwarven_warriors').targets.sort()).toEqual(['dwarven_warriors', 'grizzly_bears', 'ornithopter']);
        play('dwarven_warriors', { target: 'grizzly_bears' });
        attack('grizzly_bears');
        expect(now().o.life).toBe(18);
      });

      it('Zombie Master: other Zombies regenerate, and say so', () => {
        start({ p: { bf: ['scathe_zombies', ...lands('swamp', 4)], hand: ['zombie_master'] } });
        const asked = play('zombie_master');
        expect(offer(asked, 'zombie_master')).toBeUndefined();
        expect(text(asked.view, 'scathe_zombies')).toBe('({B}: Regenerate this permanent.)');
        play('scathe_zombies');
        expect([inPlay('scathe_zombies').regenerating, now().p.bf.filter(c => c.tapped).length]).toEqual([true, 4]);
      });

      it('Zombie Master: a Zombie with another ability has a choice', () => {
        start({ p: { bf: ['boris_devilboon', ...lands('swamp', 6), ...lands('mountain', 1)], hand: ['zombie_master'] } });
        play('zombie_master');
        expect(labels(play('boris_devilboon'))).toEqual([
          '2BR, T: Create a 1/1 black and red Demon creature token named Minor Demon.', 'B: Regenerate this permanent', 'Cancel',
        ]);
        choose('1');
        expect([inPlay('boris_devilboon').regenerating, inPlay('boris_devilboon').tapped]).toEqual([true, false]);
      });

      it('Life Matrix can still go on a Zombie that only has an ability from Zombie Master', () => {
        const given = { cost: 'B', effect: 'regenerate', description: '{B}: Regenerate this permanent', fromLord: true };
        const asked = upkeep({ p: { bf: ['life_matrix', 'zombie_master', card('scathe_zombies', 'p', { activated: given }), 'walking_dead', ...lands('swamp', 6)] }, o: {} });
        expect(offer(asked, 'life_matrix').targets.sort()).toEqual(['scathe_zombies', 'zombie_master']);
        play('life_matrix', { target: 'scathe_zombies' });
        expect(labels(play('scathe_zombies'))).toEqual(['Remove a matrix counter: Regenerate this creature', 'B: Regenerate this permanent', 'Cancel']);
      });

      it('Lord of Atlantis and Sedge Troll: the size on show counts their text', () => {
        const { view } = start({ p: { bf: ['lord_of_atlantis', 'merfolk_of_the_pearl_trident', 'sedge_troll', 'swamp'] } });
        const shown = id => { const c = view.battlefield.find(x => x.iid === id); return [c.power, c.toughness]; };
        expect(['lord_of_atlantis', 'merfolk_of_the_pearl_trident', 'sedge_troll'].map(shown)).toEqual([[2, 2], [2, 2], [3, 3]]);
      });

      it('Goblin Polka Band: taps X creatures at random, for red mana', () => {
        const asked = start({ p: { bf: ['goblin_polka_band', ...lands('plains', 2), ...lands('mountain', 3)] }, o: { bf: ['hill_giant', 'goblin_king'] } });
        expect(offer(asked, 'goblin_polka_band').maxX).toBe(3);
        play('goblin_polka_band', { x: 3 });
        expect(['hill_giant', 'goblin_king', 'goblin_polka_band'].map(id => [inPlay(id).tapped, Boolean(inPlay(id).skipNextUntap)]))
          .toEqual([[true, false], [true, true], [true, false]]);
        made = {};
        expect(offer(start({ p: { bf: ['goblin_polka_band', ...lands('plains', 5)] } }), 'goblin_polka_band')).toBeUndefined();
      });

      it('Faerie Dragon: says what luck made of it', () => {
        start({ p: { bf: ['faerie_dragon', ...lands('forest', 3)] }, o: { bf: ['hill_giant'] } });
        const asked = play('faerie_dragon');
        expect(asked.title).toBe('Faerie Dragon was played at random');
        expect(labels(asked)[0]).toMatch(/ on (Faerie Dragon|Hill Giant)$/);
        choose('0');
      });

      it('Prismatic Dragon: changes color for 2 mana, and in your upkeep', () => {
        luck(false);
        start({ p: { bf: ['prismatic_dragon', ...lands('plains', 2)] } });
        play('prismatic_dragon');
        expect(inPlay('prismatic_dragon').color).toBe('U');
        vi.restoreAllMocks();
        made = {};
        luck(true);
        upkeep({ p: { bf: [card('prismatic_dragon', 'p', { color: 'R' })] }, o: {} });
        expect(inPlay('prismatic_dragon').color).toBe('W');
      });

      it('Argothian Pixies: artifact creatures cannot block or hurt them', () => {
        start({ turn: 2, p: { bf: ['argothian_pixies'] }, o: { bf: ['obsianus_golem'] } });
        attack('argothian_pixies');
        expect(now().o.life).toBe(18);
        made = {};
        start({ active: 'o', phase: 'COMBAT_BLOCKERS', attackers: ['obsianus_golem'], p: { bf: ['argothian_pixies'] }, o: { bf: [card('obsianus_golem', 'o', { tapped: true })] } });
        act({ type: 'block', blocks: { argothian_pixies: 'obsianus_golem' } });
        expect(damageIn(untilAsked().events)).toEqual([['obsianus_golem', 2]]);
        expect(Boolean(inPlay('argothian_pixies'))).toBe(true);
      });

      it.each([[true, 14, 1], [false, 20, 0]])('Mijae Djinn: flips a coin to attack (%s)', (won, left, attackers) => {
        start({ turn: 2, p: { bf: ['mijae_djinn'] } });
        luck(won);
        const { events } = attack('mijae_djinn');
        expect([now().o.life, inPlay('mijae_djinn').tapped, events.filter(e => e.type === 'hit').length]).toEqual([left, true, attackers]);
      });

      it.each([
        ['king_suleiman', ['mijae_djinn', 'ifh_biff_efreet'], ['hill_giant'], 0],
        ['dwarven_demolition_team', ['wall_of_stone'], ['hill_giant'], 0],
        ['aswan_jaguar', ['goblin_king'], ['hill_giant'], 2],
      ])('%s: destroys only its own kind of prey', (id, prey, others, forests) => {
        const asked = start({ p: { bf: [card(id, 'p', { chosenType: 'Goblin' }), ...lands('forest', forests)] }, o: { bf: [...prey, ...others] } });
        expect(offer(asked, id).targets.sort()).toEqual([...prey].sort());
        play(id, { target: prey[0] });
        expect(names(now().o.gy)).toEqual([prey[0]]);
      });

      it("Aswan Jaguar: hunts a type from the opponent's library", () => {
        start({ p: { bf: lands('forest', 3), hand: ['aswan_jaguar'] }, o: { lib: cards(['goblin_king', 'plains', 'lightning_bolt'], 'o') } });
        const { view } = play('aswan_jaguar');
        expect(inPlay('aswan_jaguar').chosenType).toBe('Goblin');
        expect(text(view, 'aswan_jaguar')).toMatch(/\(Chosen type: Goblin\.\)$/);
      });

      it('Rainbow Knights: a random protection, and two abilities', () => {
        luck(false);
        start({ turn: 2, p: { bf: lands('plains', 4), hand: ['rainbow_knights'] } });
        const { view } = play('rainbow_knights');
        expect(inPlay('rainbow_knights').protection).toEqual(['U']);
        expect(text(view, 'rainbow_knights')).toMatch(/\(Protection from blue\.\)$/);
        play('rainbow_knights');
        const pumped = choose('1');
        expect(strength(pumped.view, 'rainbow_knights')).toBe('3/1');
        made = {};
        start({ p: { bf: [card('rainbow_knights'), 'plains'] } });
        expect(play('rainbow_knights').view.battlefield.find(c => c.iid === 'rainbow_knights').keywords).toContain('FIRST_STRIKE');
      });

      it('Ifh-Biff Efreet: either player can use it', () => {
        const hurt = sides => { made = {}; start(sides); play('ifh_biff_efreet'); return [life(), inPlay('ifh_biff_efreet').damage, inPlay('hill_giant').damage]; };
        expect(hurt({ p: { bf: ['ifh_biff_efreet', 'forest', 'hill_giant'] } })).toEqual([[19, 19], 1, 0]);
        expect(hurt({ p: { bf: ['forest', 'hill_giant'] }, o: { bf: ['ifh_biff_efreet'] } })).toEqual([[19, 19], 1, 0]);
      });

      it('Armageddon Clock: ticks, strikes, and anyone can hold it back', () => {
        const clock = who => { made = {}; return upkeep({ p: { bf: [...lands('plains', 4), ...(who === 'p' ? [card('armageddon_clock', 'p', { counters: { DOOM: 1 } })] : [])] }, o: { bf: who === 'o' ? [card('armageddon_clock', 'o', { counters: { DOOM: 2 } })] : [] } }); };
        const asked = clock('p');
        expect([asked.kind, asked.view.phase]).toEqual(['reply', 'UPKEEP']);
        expect(text(asked.view, 'armageddon_clock')).toMatch(/\(Doom counters: 2\.\)$/);
        pass();
        expect(life()).toEqual([18, 18]);
        clock('p');
        play('armageddon_clock');
        expect([life(), inPlay('armageddon_clock').counters.DOOM]).toEqual([[19, 19], 1]);
        // The opponent's clock only strikes in the opponent's draw step.
        clock('o');
        play('armageddon_clock');
        expect([life(), inPlay('armageddon_clock').counters.DOOM]).toEqual([[20, 20], 1]);
      });

      it.each([[true, 20, ['Djinn']], [false, 15, []]])('Bottle of Suleiman: a Djinn or 5 damage (%s)', (won, left, tokens) => {
        start({ p: { bf: ['bottle_of_suleiman', 'plains'] } });
        luck(won);
        const { view } = play('bottle_of_suleiman');
        const djinns = view.battlefield.filter(c => c.creature);
        expect([now().p.life, djinns.map(c => c.name), inPlay('bottle_of_suleiman')]).toEqual([left, tokens, undefined]);
        if (won) expect([strength(view, djinns[0].iid), djinns[0].keywords, djinns[0].type]).toEqual(['5/5', ['FLYING'], 'Token Artifact Creature']);
      });

      it('Clockwork Avian: unwinds as it fights, and can be wound in your upkeep', () => {
        const { view } = start({ turn: 2, p: { bf: ['clockwork_avian'] } });
        expect(strength(view, 'clockwork_avian')).toBe('4/4');
        attack('clockwork_avian');
        expect([now().o.life, inPlay('clockwork_avian').counters.P1P0]).toEqual([16, 3]);
        made = {};
        const asked = upkeep({ p: { bf: [card('clockwork_avian', 'p', { counters: { P1P0: 1 } }), ...lands('plains', 5)] }, o: {} });
        expect(offer(asked, 'clockwork_avian').maxX).toBe(3);
        play('clockwork_avian', { x: 3 });
        expect(inPlay('clockwork_avian').counters.P1P0).toBe(4);
      });

      it('Power Struggle: swaps two permanents that share a type each upkeep', () => {
        upkeep({ p: { bf: ['power_struggle', 'hill_giant'] }, o: { bf: ['grizzly_bears', 'mox_ruby'] } });
        expect([inPlay('hill_giant').controller, inPlay('grizzly_bears').controller, inPlay('mox_ruby').controller]).toEqual(['o', 'p', 'o']);
        made = {};
        upkeep({ p: { bf: ['power_struggle', 'hill_giant'] }, o: { bf: ['mox_ruby'] } });
        expect(inPlay('hill_giant').controller).toBe('p');
      });

      it('Cyclone: asks for a green mana more each time, and hurts everyone', () => {
        const blow = () => { made = {}; return upkeep({ p: { bf: [card('cyclone', 'p', { counters: { WIND: 1 } }), ...lands('forest', 2), 'hill_giant'] }, o: { bf: ['grizzly_bears'] } }); };
        expect(labels(blow())).toEqual(['Pay GG', 'Sacrifice it']);
        choose('PAY');
        expect([life(), inPlay('hill_giant').damage, inPlay('grizzly_bears')]).toEqual([[18, 18], 2, undefined]);
        blow();
        choose('DECLINE');
        expect([life(), inPlay('cyclone')]).toEqual([[20, 20], undefined]);
      });

      it('Necropolis of Azar: nonblack deaths become Spawn of Azar', () => {
        start({ p: { bf: ['necropolis_of_azar', ...lands('swamp', 5), ...lands('mountain', 2)], hand: ['lightning_bolt', 'lightning_bolt'] }, o: { bf: ['grizzly_bears', 'black_knight'] } });
        expect(offer(play('lightning_bolt', { target: 'black_knight' }), 'necropolis_of_azar')).toBeUndefined();
        expect(offer(play('lightning_bolt2', { target: 'grizzly_bears' }), 'necropolis_of_azar')).toBeDefined();
        luck(false);
        const { view } = play('necropolis_of_azar');
        const [spawn] = view.battlefield.filter(c => c.creature);
        expect([spawn.name, spawn.color, strength(view, spawn.iid), spawn.keywords, inPlay('necropolis_of_azar').counters.HUSK]).toEqual(['Spawn of Azar', 'B', '2/2', ['SWAMPWALK'], 0]);
      });

      it('Call from the Grave: a random creature, for its mana value in life', () => {
        start({ p: { bf: lands('swamp', 3), hand: ['call_from_the_grave'] }, o: { gy: ['mox_ruby', 'hill_giant'] } });
        play('call_from_the_grave');
        expect([inPlay('hill_giant').controller, life()]).toEqual(['p', [16, 20]]);
        made = {};
        expect(offer(start({ p: { bf: lands('swamp', 3), hand: ['call_from_the_grave'] } }), 'call_from_the_grave')).toBeUndefined();
      });

      it('Whimsy: plays X effects and lists them', () => {
        start({ p: { bf: lands('island', 6), hand: ['whimsy'] }, o: { bf: ['hill_giant', 'mox_ruby'] } });
        const asked = play('whimsy', { x: 4 });
        expect([asked.title, asked.options.length > 0 && asked.options.length <= 4]).toEqual(['Whimsy was played at random', true]);
        choose('0');
      });

      it('Deep Water: every land makes blue mana, until end of turn', () => {
        const asked = start({ turn: 2, p: { bf: ['deep_water', 'island', ...lands('forest', 2)], hand: ['counterspell', 'hurkyls_recall'] } });
        expect(offer(asked, 'hurkyls_recall')).toBeDefined();
        play('deep_water');
        expect(offer(play('hurkyls_recall', { target: 'o' }), 'deep_water')).toBeUndefined();
        expect([now().p.bf.filter(c => c.tapped).length, now().p.life]).toEqual([3, 20]);
        endOfTurn();
        expect(now().p.deepWater).toBe(false);
      });
    });
  });

  describe('cards that were offered for the wrong thing or at the wrong time', () => {
    const targetsOf = (asked, iid) => offer(asked, iid)?.targets ?? [];

    it('Library of Alexandria: draws only with seven cards in hand', () => {
      const seven = Array(7).fill('mox_ruby');
      expect(offer(start({ p: { bf: ['library_of_alexandria'], hand: seven } }), 'library_of_alexandria')).toBeDefined();
      made = {};
      expect(offer(start({ p: { bf: ['library_of_alexandria'], hand: seven.slice(1) } }), 'library_of_alexandria')).toBeUndefined();
    });

    it('Relic Barrier: artifacts only', () => {
      expect(targetsOf(start({ p: { bf: ['relic_barrier'] }, o: { bf: ['hill_giant', 'mox_ruby', 'forest'] } }), 'relic_barrier')).not.toContain('hill_giant');
    });

    it('Righteousness: not outside a fight', () => {
      expect(offer(start({ p: { bf: ['plains', 'grizzly_bears'], hand: ['righteousness'] }, o: { bf: ['hill_giant'] } }), 'righteousness')).toBeUndefined();
    });

    it('Witch Hunter: a player with one ability, an opponent\'s creature with the other', () => {
      const asked = start({ p: { bf: ['witch_hunter', 'grizzly_bears', ...lands('plains', 3)] }, o: { bf: ['hill_giant', 'black_knight'] } });
      expect(targetsOf(asked, 'witch_hunter').sort()).toEqual(['hill_giant', 'o', 'p']);
      play('witch_hunter', { target: 'hill_giant' });
      expect([now().o.hand.at(-1).id, now().p.bf.filter(c => c.id === 'plains' && c.tapped)]).toEqual(['hill_giant', expect.objectContaining({ length: 3 })]);
    });

    it('Rocket Launcher: not on the turn it comes in', () => {
      const fire = summoningSick => { made = {}; return offer(start({ p: { bf: [card('rocket_launcher', 'p', { summoningSick }), ...lands('forest', 2)] } }), 'rocket_launcher'); };
      expect([fire(true), fire(false)]).toEqual([undefined, expect.anything()]);
    });

    it('Rag Man: only while the opponent has cards in hand', () => {
      const asked = hand => { made = {}; return offer(start({ p: { bf: ['rag_man', ...lands('swamp', 3)] }, o: { hand } }), 'rag_man'); };
      expect([asked([]), asked(['forest'])]).toEqual([undefined, expect.anything()]);
    });

    it('Gaea\'s Liege: a land that isn\'t a Forest', () => {
      const asked = start({ p: { bf: ['gaea_liege', 'forest'] }, o: { bf: ['island', 'hill_giant'] } });
      expect(targetsOf(asked, 'gaea_liege')).toEqual(['island']);
      play('gaea_liege', { target: 'island' });
      expect(inPlay('island').subtypeEff).toContain('Forest');
    });

    it('Rock Hydra: grows only in your upkeep', () => {
      const hydra = () => card('rock_hydra', 'p', { counters: { P1P1: 3 } });
      // There is nothing to choose between then.
      start({ p: { bf: [hydra(), ...lands('mountain', 3)] } });
      expect([play('rock_hydra').kind, inPlay('rock_hydra').damageShield]).toEqual(['main', 1]);
      made = {};
      start({ turn: 2, phase: 'END', active: 'o', p: { bf: [hydra(), ...lands('mountain', 3)], lib: cards(['forest', 'forest']) }, o: { lib: cards(['forest']) } });
      const asked = play('rock_hydra');
      expect([now().phase, labels(asked)]).toEqual(['UPKEEP', ['Prevent the next 1 damage to this creature this turn', 'Put a +1/+1 counter on this creature', 'Cancel']]);
      choose(asked.options[1].id);
      expect(inPlay('rock_hydra').counters.P1P1).toBe(4);
    });

    it('Kudzu: asks where it goes', () => {
      start({ p: { bf: [card('kudzu', 'p', { enchantedLandIid: 'mountain' }), 'mountain', 'swamp'], hand: ['lightning_bolt'] }, o: { bf: ['island'] } });
      const asked = play('lightning_bolt', { target: 'o' });
      expect([asked.title, labels(asked)]).toEqual(['Kudzu: choose a land to attach it to', ['Theirs: Island', 'Yours: Swamp', 'None']]);
      choose('island');
      expect([inPlay('kudzu').enchantedLandIid, inPlay('mountain'), now().o.life]).toEqual(['island', undefined, 17]);
    });
  });

  it('stops for Soltari Guerrillas between blocks and damage', () => {
    let asked = start({ p: { bf: ['soltari_guerrillas'] }, o: { bf: ['hill_giant'] }, phase: 'COMBAT_AFTER_ATTACKERS', attackers: ['soltari_guerrillas'] });
    for (let i = 0; i < 3 && now().phase !== 'COMBAT_AFTER_BLOCKERS'; i++) asked = pass();
    expect([now().phase, asked.kind, asked.playable?.map(o => o.iid)]).toEqual(['COMBAT_AFTER_BLOCKERS', 'reply', ['soltari_guerrillas']]);
  });

  // The engine writes to the console when it blocks a play. The flow should never offer one of those.
  it('plays every card it accepts', () => {
    const complaints = vi.spyOn(console, 'warn').mockImplementation(() => {});
    const colors = ['plains', 'island', 'swamp', 'mountain', 'forest'];
    const failed = [];
    for (const { id, type } of ALL_CARDS.filter(c => !unsupportedCards([c]).length)) {
      made = {};
      const spell = /Instant|Sorcery|Enchantment/.test(type);
      try {
        let asked = start({
          p: { bf: [...colors.flatMap(land => lands(land, 2)), 'ornithopter', ...(spell ? [] : [id])], hand: [id], gy: ['hill_giant', 'mox_pearl'] },
          o: { bf: ['forest', 'grizzly_bears', 'mox_ruby'] },
        });
        for (let i = 0; i < 6 && asked.kind !== 'over'; i++) {
          const mine = asked.playable?.find(o => byId(id).name === [...now().p.bf, ...now().p.hand].find(c => c.iid === o.iid)?.name);
          if (asked.kind === 'main' && mine) asked = play(mine.iid, { target: mine.targets?.[0], x: mine.maxX ? 1 : 0 });
          else if (asked.kind === 'choice') asked = choose(asked.options[0].id);
          else break;
        }
      } catch (error) { failed.push(`${id}: ${error.message}`); }
    }
    const blocked = complaints.mock.calls.flat().filter(text => /CAST_SPELL blocked/.test(text));
    complaints.mockRestore();
    expect(failed).toEqual([]);
    expect([...new Set(blocked)]).toEqual([]);
  }, 180000);
});

// Two filters had one name, and the later one won.
describe('@engine Battle Swap', () => {
  it('aims at whoever is in a fight', () => {
    made = {};
    const [giant, wurm] = [card('hill_giant', 'o'), card('craw_wurm')];
    const side = bf => ({ bf, hand: [], mana: { W: 0, U: 1, B: 0, R: 1, G: 0, C: 0 } });
    const state = { phase: 'COMBAT_AFTER_BLOCKERS', active: 'o', attackers: ['hill_giant'], blockers: { craw_wurm: 'hill_giant' }, stack: [], turnState: {},
      o: side([{ ...giant, attacking: true }]), p: side([{ ...wurm, blocking: 'hill_giant' }]) };
    expect(spellTargets(card('battle_swap'), state)).toEqual(['craw_wurm']);
  });
});

describe('@engine Negate', () => {
  beforeEach(() => {
    made = {};
    host = createDuelHost();
    flow = createDuelFlow(host);
    flow.begin(JSON.stringify({ seed: 7, playerArchetype: 'BLUE_TEMPO', opponent: 'WHITE_WEENIE' }));
    untilAsked();
    act({ type: 'keep' });
    untilAsked();
  });
  afterEach(() => host.end());

  it('asks which sign to change', () => {
    const s = host.current();
    host.apply({ type: 'DEBUG_SET_ACTIVE', patch: { phase: 'MAIN_1', active: 'p', stack: [],
      p: { ...s.p, hand: [card('negate')], bf: [card('crusade'), card('island')] }, o: { ...s.o, hand: [], bf: [] } } });
    const asked = play('negate', { target: 'crusade' });
    expect(asked.options.map(o => o.label)).toEqual(['+1 in +1/+1 (power)', '+1 in +1/+1 (toughness)', 'Cancel']);
  });
});
