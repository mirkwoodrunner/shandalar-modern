// tests/e2e/cleanup-discard.spec.ts
// CleanupDiscardModal: the human player's cleanup-step hand-limit discard
// picker. See docs/SYSTEMS.md Section 29 and docs/MECHANICS_INDEX.md.
// Modeled on tests/e2e/tutor-modal.spec.ts's confirm-button-gating pattern
// and tests/e2e/discard-centralization.spec.ts's state-seeding via
// DEBUG_SET_ACTIVE.

import { test, expect, Page } from '@playwright/test';

const SANDBOX_URL = '/?duel=sandbox&aiSpeed=0';
const SANDBOX_MOBILE_URL = '/?duel=sandbox-mobile&aiSpeed=0';

async function waitForDuel(page: Page) {
  await page.waitForSelector('[data-testid="duel-screen"]', { timeout: 10_000 });
}

async function waitForDuelMobile(page: Page) {
  await page.waitForSelector('[data-testid="duel-screen-wrapper"]', { timeout: 10_000 });
}

async function dismissMulligan(page: Page) {
  const keepBtn = page.getByTestId('mulligan-keep');
  if (await keepBtn.isVisible({ timeout: 5_000 }).catch(() => false)) {
    await keepBtn.click().catch(() => {});
    await keepBtn.waitFor({ state: 'hidden', timeout: 3_000 }).catch(() => {});
  }
}

async function waitForMain1(page: Page) {
  await page.waitForFunction(() => {
    const s = (window as any).__duelState?.();
    return s && s.phase === 'MAIN_1' && s.active === 'p';
  }, { timeout: 20_000 });
}

async function openCleanupDiscardModal(page: Page, count = 2, total = 9) {
  await page.evaluate(({ count, total }) => {
    const s = (window as any).__duelState();
    const hand = Array.from({ length: total }, (_, i) => ({
      iid: `cd-c${i}`, id: 'lightning_bolt', name: `Cleanup Card ${i}`, type: 'Instant',
      color: 'R', cmc: 1, cost: 'R', keywords: [], tapped: false, damage: 0, counters: {},
      eotBuffs: [], enchantments: [], controller: 'p',
    }));
    (window as any).__duelDispatch({
      type: 'DEBUG_SET_ACTIVE',
      patch: {
        phase: 'END', active: 'p', priorityWindow: false, stack: [],
        p: { ...s.p, hand }, ruleset: { ...s.ruleset, maxHandSize: total - count },
      },
    });
  }, { count, total });
  await page.waitForFunction(({ total }) => (window as any).__duelState?.().p.hand.length === total, { total }, { timeout: 5_000 });
  await page.evaluate(() => (window as any).__duelDispatch({ type: 'ADVANCE_PHASE' })); // END -> CLEANUP
  await page.waitForSelector('[data-testid="cleanup-discard-modal"]', { timeout: 5_000 });
}

function runSuite(viewport: { width: number; height: number }, label: string, url: string, waitForScreen: (page: Page) => Promise<void>) {
  test.describe(`@engine-core-mechanics-1 CleanupDiscardModal [${label}]`, () => {
    test.use({ viewport });

    test.beforeEach(async ({ page }) => {
      await page.goto(url);
      await waitForScreen(page);
      await dismissMulligan(page);
      await waitForMain1(page);
    });

    // Disrupting Scepter and Balance ask the player during the AI's turn. The AI
    // loop has to wait, and its 10 second stall watchdog must not fire meanwhile.
    test("the AI waits on its own turn while the player picks", async ({ page }) => {
      test.setTimeout(60_000);
      const errors: string[] = [];
      page.on('console', m => { if (/watchdog/i.test(m.text())) errors.push(m.text()); });
      await page.evaluate(() => {
        const s = (window as any).__duelState();
        const card = (iid: string, over = {}) => ({
          iid, id: 'lightning_bolt', name: iid, type: 'Instant', color: 'R', cmc: 1, cost: 'R', keywords: [], tapped: false,
          damage: 0, counters: {}, eotBuffs: [], enchantments: [], controller: 'p', ...over,
        });
        const land = (iid: string) => card(iid, { id: 'plains', type: 'Land', subtype: 'Basic Plains', produces: ['W'], cost: '', cmc: 0 });
        (window as any).__duelDispatch({
          type: 'DEBUG_SET_ACTIVE',
          patch: {
            phase: 'MAIN_1', active: 'o', priorityWindow: false, stack: [],
            p: { ...s.p, hand: [card('ask-a'), card('ask-b')], bf: [land('ask-l1'), land('ask-l2')] }, o: { ...s.o, hand: [], bf: [] },
            pendingCleanupDiscard: { controller: 'p', count: 1, sourceName: 'Disrupting Scepter' },
          },
        });
      });
      await expect(page.getByTestId('cleanup-discard-modal')).toContainText('Disrupting Scepter: Discard');
      await page.waitForTimeout(11_500);
      const phase = () => page.evaluate(() => { const s = (window as any).__duelState(); return s.active + ':' + s.phase; });
      expect(await phase()).toBe('o:MAIN_1');
      // The same for a permanent Balance takes, which uses the choice list.
      await page.evaluate(() => (window as any).__duelDispatch({ type: 'DEBUG_SET_ACTIVE', patch: {
        pendingCleanupDiscard: null,
        pendingChoice: { id: 'c', kind: 'balanceSacrifice', stage: 'land', sourceCardId: 'balance', controller: 'p', prompt: 'Balance: sacrifice a land, 1 to go', options: [{ id: 'ask-l1', label: 'Plains' }, { id: 'ask-l2', label: 'Plains' }] },
      } }));
      await expect(page.getByTestId('choice-modal')).toContainText('Balance: sacrifice a land');
      await page.waitForTimeout(2_000);
      expect(await phase()).toBe('o:MAIN_1');
      await page.evaluate(() => (window as any).__duelDispatch({ type: 'DEBUG_SET_ACTIVE', patch: {
        pendingChoice: null, pendingCleanupDiscard: { controller: 'p', count: 1, sourceName: 'Disrupting Scepter' },
      } }));
      await page.getByTestId('cleanup-discard-card-ask-b').click();
      await page.getByTestId('cleanup-discard-confirm').click();
      // The AI carries on: it plays its main phase and offers the player a reply.
      await page.waitForFunction(() => { const s = (window as any).__duelState(); return s.priorityWindow && s.priorityPasser === 'o'; }, undefined, { timeout: 8_000 });
      expect(await page.evaluate(() => (window as any).__duelState().p.gy.some((c: any) => c.iid === 'ask-b'))).toBe(true);
      expect(errors).toEqual([]);
    });

    test('confirm button disabled before any selection', async ({ page }) => {
      await openCleanupDiscardModal(page, 2, 9);
      await expect(page.locator('[data-testid="cleanup-discard-confirm"]')).toBeDisabled();
    });

    test('confirm button stays disabled with fewer than the required selection', async ({ page }) => {
      await openCleanupDiscardModal(page, 2, 9);
      await page.locator('[data-testid="cleanup-discard-card-cd-c0"]').click();
      await expect(page.locator('[data-testid="cleanup-discard-confirm"]')).toBeDisabled();
    });

    test('confirm button enables once exactly the required count is selected', async ({ page }) => {
      await openCleanupDiscardModal(page, 2, 9);
      await page.locator('[data-testid="cleanup-discard-card-cd-c0"]').click();
      await page.locator('[data-testid="cleanup-discard-card-cd-c1"]').click();
      await expect(page.locator('[data-testid="cleanup-discard-confirm"]')).toBeEnabled();
    });

    test('clicking a selected card again deselects it', async ({ page }) => {
      await openCleanupDiscardModal(page, 2, 9);
      const card0 = page.locator('[data-testid="cleanup-discard-card-cd-c0"]');
      await card0.click();
      await card0.click();
      await page.locator('[data-testid="cleanup-discard-card-cd-c1"]').click();
      await expect(page.locator('[data-testid="cleanup-discard-confirm"]')).toBeDisabled();
    });

    test('clicking beyond the required count is a no-op (does not replace an existing selection)', async ({ page }) => {
      await openCleanupDiscardModal(page, 2, 9);
      await page.locator('[data-testid="cleanup-discard-card-cd-c0"]').click();
      await page.locator('[data-testid="cleanup-discard-card-cd-c1"]').click();
      await page.locator('[data-testid="cleanup-discard-card-cd-c2"]').click(); // 3rd click, over cap

      const state = await page.evaluate(() => (window as any).__duelState());
      expect(state.pendingCleanupDiscard).toEqual({ controller: 'p', count: 2 });
      await expect(page.locator('[data-testid="cleanup-discard-confirm"]')).toBeEnabled();
    });

    test('confirming discards exactly the selected cards and closes the modal', async ({ page }) => {
      await openCleanupDiscardModal(page, 2, 9);
      await page.locator('[data-testid="cleanup-discard-card-cd-c3"]').click();
      await page.locator('[data-testid="cleanup-discard-card-cd-c5"]').click();
      await page.locator('[data-testid="cleanup-discard-confirm"]').click();

      await expect(page.locator('[data-testid="cleanup-discard-modal"]')).not.toBeVisible();
      const state = await page.evaluate(() => (window as any).__duelState());
      expect(state.p.hand.length).toBe(7);
      expect(state.p.gy.map((c: any) => c.iid).sort()).toEqual(['cd-c3', 'cd-c5']);
      expect(state.pendingCleanupDiscard).toBeFalsy();
    });
  });
}

runSuite({ width: 1280, height: 800 }, 'desktop', SANDBOX_URL, waitForDuel);
runSuite({ width: 390, height: 844 }, 'mobile', SANDBOX_MOBILE_URL, waitForDuelMobile);
