// tests/e2e/ai-creature-abilities.spec.ts
//
// The web's AI loop with an opponent that uses a creature's ability in combat: the ability resolves, and the turn
// goes on. When the AI does that is covered by tests/scenarios/ai-creature-abilities.test.js.

import { test, expect, Page } from '@playwright/test';

const state = (page: Page) => page.evaluate(() => (window as any).__duelState());

const creature = (iid: string, controller: string, over: Record<string, any>) => ({
  iid, id: iid, name: iid, type: 'Creature', subtype: '', cmc: 1, controller, tapped: false, summoningSick: false, attacking: false,
  blocking: null, damage: 0, counters: {}, eotBuffs: [], enchantments: [], keywords: [], ...over,
});
const land = (iid: string, color: string) => ({
  iid, id: iid, name: iid, type: 'Land', subtype: '', controller: 'o', tapped: false, produces: [color], counters: {}, enchantments: [], eotBuffs: [],
});

async function start(page: Page, patch: (s: any) => any) {
  await page.goto('/?duel=sandbox&aiSpeed=0');
  await page.waitForFunction(() => typeof (window as any).__duelDispatch === 'function' && typeof (window as any).__duelState === 'function', { timeout: 15000 });
  const keep = page.locator('[data-testid="mulligan-keep"]');
  if (await keep.isVisible({ timeout: 1500 }).catch(() => false)) await keep.click();
  await page.waitForTimeout(300);
  await page.evaluate(p => (window as any).__duelDispatch({ type: 'DEBUG_SET_ACTIVE', patch: p }), patch(await state(page)));
  await page.waitForFunction(() => (window as any).__duelState().active === 'o'); // It shows the state of the last render.
}

/** Passes, and doesn't block, for the player whenever the duel lets them, until `done`. */
async function passUntil(page: Page, done: (s: any) => boolean) {
  for (let i = 0; i < 60; i++) {
    const s = await state(page);
    if (done(s)) return s;
    if (s.priorityWindow && s.priorityPasser === 'o') await page.evaluate(() => (window as any).__duelDispatch({ type: 'PASS_PRIORITY', who: 'p' }));
    else if (s.active === 'o' && s.phase === 'COMBAT_BLOCKERS') await page.evaluate(() => (window as any).__duelDispatch({ type: 'ADVANCE_PHASE' })); // No blocks.
    await page.waitForTimeout(150);
  }
  throw new Error(`The duel stopped in ${JSON.stringify(await page.evaluate(() => { const s = (window as any).__duelState(); return [s.active, s.phase, s.priorityWindow, s.stack.length]; }))}`);
}

test.describe('@engine AI creature abilities', () => {
  test('a dragon breathes fire with all the opponent\'s mana, and the turn goes on', async ({ page }) => {
    await start(page, s => ({
      active: 'o', phase: 'COMBAT_ATTACKERS', attackers: [], blockers: {}, stack: [], priorityWindow: false,
      p: { ...s.p, life: 20, hand: [], bf: [] },
      o: { ...s.o, hand: [], bf: [creature('dragon', 'o', { color: 'R', power: 5, toughness: 5, keywords: ['FLYING'], activated: { cost: 'R', effect: 'pumpPower' } }),
        land('r1', 'R'), land('r2', 'R'), land('r3', 'R')] },
    }));
    const s = await passUntil(page, x => x.active === 'p');
    expect(s.p.life).toBe(12);
  });
});
