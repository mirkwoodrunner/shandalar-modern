// "Sacrifice this unless you pay" in the player's upkeep: the prompt must leave
// the lands within reach, because the mana has to be made while it is open.

import { test, expect, Page } from '@playwright/test';

const lands = ['swamp', 'swamp', 'swamp'].map((id, i) => ({
  iid: `uc-land-${i}`, id, name: 'Swamp', type: 'Land', subtype: 'Basic Swamp', color: '', cmc: 0, cost: '', keywords: [],
  tapped: false, damage: 0, counters: {}, eotBuffs: [], enchantments: [], produces: ['B'], controller: 'p',
}));
const creature = {
  type: 'Creature', color: 'B', keywords: [], tapped: false, summoningSick: false, damage: 0,
  counters: {}, eotBuffs: [], enchantments: [], controller: 'p',
};
const efreet = { ...creature, iid: 'uc-1', id: 'junun_efreet', name: 'Junun Efreet', cmc: 3, cost: '1BB', power: 3, toughness: 3, upkeep: 'sacrificeUnless_BB' };
const hordes = { ...creature, iid: 'uc-1', id: 'demonic_hordes', name: 'Demonic Hordes', cmc: 6, cost: '3BBB', power: 5, toughness: 5, upkeep: 'demonicHordesUpkeep' };

async function reachUpkeep(page: Page, card: object) {
  await page.goto('/?duel=sandbox&aiSpeed=0');
  await page.waitForFunction(() => typeof (window as any).__duelDispatch === 'function', { timeout: 15000 });
  const keep = page.locator('[data-testid="mulligan-keep"]');
  if (await keep.isVisible({ timeout: 1500 }).catch(() => false)) await keep.click();
  await page.evaluate((bf: any) => {
    const s = (window as any).__duelState();
    (window as any).__duelDispatch({
      type: 'DEBUG_SET_ACTIVE',
      patch: { phase: 'UNTAP', active: 'p', priorityWindow: false, stack: [], p: { ...s.p, bf } },
    });
    (window as any).__duelDispatch({ type: 'ADVANCE_PHASE' });
  }, [card, ...lands]);
  await expect(page.locator('[data-testid="pay-to-untap-prompt"]')).toBeVisible();
}

const mine = (page: Page) => page.evaluate(() => {
  const { p, pendingUpkeepChoice } = (window as any).__duelState();
  return { cards: p.bf.map((c: any) => c.iid), life: p.life, open: !!pendingUpkeepChoice };
});

for (const [label, viewport] of [['desktop', { width: 1280, height: 800 }], ['mobile', { width: 390, height: 844 }]] as const) {
  test.describe(`@engine @mobile Upkeep cost prompt [${label}]`, () => {
    test.use({ viewport });

    test('a player taps lands and pays while it is open', async ({ page }) => {
      await reachUpkeep(page, efreet);
      const pay = page.locator('[data-testid="pay-to-untap-pay"]');
      await expect(pay).toBeDisabled();
      for (const iid of ['uc-land-0', 'uc-land-1']) await page.locator(`[data-testid="bf-card-${iid}"]`).click();
      await expect(pay).toBeEnabled();
      await pay.click();
      await expect.poll(() => mine(page)).toMatchObject({ open: false, life: 20 });
      expect((await mine(page)).cards).toContain('uc-1');
    });

    test('refusing says and does what the card threatens', async ({ page }) => {
      await reachUpkeep(page, hordes);
      const refuse = page.locator('[data-testid="pay-to-untap-decline"]');
      await expect(refuse).toHaveText('Tap it and lose a land');
      await refuse.click();
      await expect.poll(() => mine(page)).toMatchObject({ open: false, life: 20, cards: ['uc-1', 'uc-land-1', 'uc-land-2'] });
    });
  });
}
