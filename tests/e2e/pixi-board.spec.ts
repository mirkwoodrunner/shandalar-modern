import { test, expect, type Page } from '@playwright/test';

// @engine @mobile PixiJS board renderer.
// The Pixi layer draws every duel card on a canvas over the board. The DOM
// cards stay in place, invisible, as the hit layer: clicks, data-testids and
// the targeting arrow still go through them. `?board=dom` turns Pixi off.
//
// page.goto() uses waitUntil: 'domcontentloaded' -- see
// tests/e2e/ante-system-complete.spec.ts for why ('load' hangs here).

async function boot(page: Page, extra = '') {
  const vp = page.viewportSize()!;
  const route = vp.width < 640 ? 'sandbox-mobile' : 'sandbox';
  await page.goto(`/?duel=${route}&aiSpeed=0&cards=grizzly_bears${extra}`, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(
    () => typeof (window as any).__duelDispatch === 'function' && typeof (window as any).__duelState === 'function',
    { timeout: 15000 },
  );
  const keepBtn = page.locator('[data-testid="mulligan-keep"]');
  if (await keepBtn.isVisible({ timeout: 1500 }).catch(() => false)) {
    await keepBtn.click();
    await page.waitForTimeout(300);
  }
}

async function waitForPixi(page: Page) {
  await page.waitForFunction(() => document.documentElement.getAttribute('data-pixi-board') === 'on', null, { timeout: 15000 });
  await page.waitForFunction(() => typeof (window as any).__pixiBoard === 'function');
}

function handCardSelector(page: Page, iid: string): string {
  return page.viewportSize()!.width < 640
    ? `[data-testid="hand-card"][data-iid="${iid}"]`
    : `[data-testid="hand-card-${iid}"]`;
}

test.describe('@engine @mobile Pixi board', () => {
  test('PIXI-01: canvas mounts and DOM cards become an invisible hit layer', async ({ page }) => {
    await boot(page);
    await waitForPixi(page);
    await expect(page.locator('[data-testid="pixi-board-layer"] canvas')).toHaveCount(1);
    const iid = await page.evaluate(() => (window as any).__duelState().p.hand[0].iid);
    const card = page.locator(`[data-pixi][data-iid="${iid}"]`).first();
    await expect(card).toHaveCSS('opacity', '0');
  });

  test('PIXI-02: every hand card gets a Pixi view that settles on its DOM box', async ({ page }) => {
    await boot(page);
    await waitForPixi(page);
    const handIids: string[] = await page.evaluate(() => (window as any).__duelState().p.hand.map((c: any) => c.iid));
    await expect.poll(async () => {
      const views = await page.evaluate(() => (window as any).__pixiBoard());
      return handIids.every(k => views.some((v: any) => v.k === k));
    }).toBe(true);
    // Allow the entry fade/springs to finish, then compare against the DOM box.
    await page.waitForTimeout(900);
    const iid = handIids[0];
    const box = await page.locator(handCardSelector(page, iid)).boundingBox();
    const view = await page.evaluate((k) => (window as any).__pixiBoard().find((v: any) => v.k === k), iid);
    expect(box).not.toBeNull();
    expect(Math.abs(view.x - (box!.x + box!.width / 2))).toBeLessThanOrEqual(2);
    expect(Math.abs(view.y - (box!.y + box!.height / 2))).toBeLessThanOrEqual(2);
  });

  test('PIXI-03: playing a land through the hidden DOM card moves its Pixi view to the battlefield', async ({ page }) => {
    await boot(page, ',forest');
    await waitForPixi(page);
    const forest = await page.evaluate(() => (window as any).__duelState().p.hand.find((c: any) => c.name === 'Forest')?.iid);
    expect(forest).toBeTruthy();
    await page.click(handCardSelector(page, forest));
    await page.getByTestId('cast-button').first().click();
    await expect(page.locator(`[data-testid="bf-card-${forest}"]`)).toHaveCount(1);
    await expect.poll(async () => {
      const v = await page.evaluate((k) => (window as any).__pixiBoard().find((x: any) => x.k === k), forest);
      return v ? `${v.kind}:${v.z}` : 'none';
    }).toBe('pip:bf');
    // Tapping it still works through the hit layer.
    await page.click(`[data-testid="bf-card-${forest}"]`);
    await expect.poll(() => page.evaluate((k) => (window as any).__duelState().p.bf.find((c: any) => c.iid === k)?.tapped, forest)).toBe(true);
  });

  test('PIXI-04: a permanent that leaves the battlefield plays a leave animation, then is removed', async ({ page }) => {
    await boot(page);
    await waitForPixi(page);
    const bear = {
      iid: 'pixi-bear', id: 'grizzly_bears', name: 'Grizzly Bears', type: 'Creature', subtype: 'Bear', color: 'G',
      cmc: 2, cost: '1G', power: 2, toughness: 2, keywords: [], tapped: false, summoningSick: false,
      attacking: false, blocking: null, damage: 0, counters: {}, eotBuffs: [], enchantments: [], controller: 'o',
    };
    await page.evaluate((b) => {
      const s = (window as any).__duelState();
      (window as any).__duelDispatch({ type: 'DEBUG_SET_ACTIVE', patch: { o: { ...s.o, bf: [b] } } });
    }, bear);
    await expect.poll(() => page.evaluate(() => !!(window as any).__pixiBoard().find((v: any) => v.k === 'pixi-bear'))).toBe(true);
    await page.evaluate(() => {
      const s = (window as any).__duelState();
      (window as any).__duelDispatch({ type: 'DEBUG_SET_ACTIVE', patch: { o: { ...s.o, bf: [] } } });
    });
    await expect.poll(() => page.evaluate(() => (window as any).__pixiBoard().find((v: any) => v.k === 'pixi-bear')?.leaving ?? 'gone'))
      .toBe(true);
    await expect.poll(() => page.evaluate(() => (window as any).__pixiBoard().find((v: any) => v.k === 'pixi-bear') ? 'present' : 'gone'))
      .toBe('gone');
  });

  test('PIXI-06: mulligan modal cards stay DOM-drawn and visible above the canvas', async ({ page }) => {
    const vp = page.viewportSize()!;
    const route = vp.width < 640 ? 'sandbox-mobile' : 'sandbox';
    await page.goto(`/?duel=${route}&aiSpeed=0`, { waitUntil: 'domcontentloaded' });
    await waitForPixi(page);
    const keep = page.locator('[data-testid="mulligan-keep"]');
    await expect(keep).toBeVisible();
    // The modal's hand cards must not join the Pixi board (they would be
    // hidden and redrawn underneath the modal).
    const modalCards = page.locator('[data-testid="mulligan-keep"]').locator('xpath=ancestor::*[.//*[@data-iid]][1]').locator('[data-iid]');
    expect(await modalCards.count()).toBeGreaterThan(0);
    for (const el of await modalCards.all()) {
      expect(await el.getAttribute('data-pixi')).toBeNull();
      await expect(el).toHaveCSS('opacity', '1');
    }
  });

  test('PIXI-05: ?board=dom keeps the DOM board and mounts no canvas', async ({ page }) => {
    await boot(page, '&board=dom');
    await page.waitForTimeout(800);
    await expect(page.locator('[data-testid="pixi-board-layer"] canvas')).toHaveCount(0);
    expect(await page.evaluate(() => document.documentElement.getAttribute('data-pixi-board'))).toBeNull();
    const iid = await page.evaluate(() => (window as any).__duelState().p.hand[0].iid);
    await expect(page.locator(`[data-pixi][data-iid="${iid}"]`).first()).toHaveCSS('opacity', '1');
  });
});
