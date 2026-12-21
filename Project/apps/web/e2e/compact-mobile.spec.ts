import { expect, test, type Locator, type Page } from '@playwright/test';

async function expectFullyInsideViewport(page: Page, locator: Locator, label: string) {
  await expect(locator, `${label} should be visible`).toBeVisible();
  const box = await locator.boundingBox();
  const vp = page.viewportSize();
  expect(box, `${label} should have a bounding box`).not.toBeNull();
  expect(vp, 'viewport size should be available').not.toBeNull();
  if (!box || !vp) return;
  expect(box.x, `${label} left edge inside viewport`).toBeGreaterThanOrEqual(0);
  expect(box.y, `${label} top edge inside viewport`).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, `${label} right edge inside viewport`).toBeLessThanOrEqual(vp.width + 1);
  expect(box.y + box.height, `${label} bottom edge inside viewport`).toBeLessThanOrEqual(
    vp.height + 1,
  );
}

async function expectNoHorizontalOverflow(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(1);
}

test.describe('Compact mobile viewport (360x640)', () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 640 });
  });

  test('setup card, bot selector, active game, and post-game dock fit without clipping', async ({
    page,
  }) => {
    await page.goto('/');
    await expectNoHorizontalOverflow(page);

    // 1. Setup card fits above the fold with Start Game button visible
    await expectFullyInsideViewport(page, page.getByTestId('new-game-btn'), 'new-game-btn');
    await expectFullyInsideViewport(page, page.getByTestId('theme-toggle-btn'), 'theme-toggle-btn');

    // 2. Bot selector modal opens cleanly without horizontal overflow
    await page.getByTestId('open-bot-selector-btn').click();
    await expect(page.getByTestId('bot-selector-modal')).toBeVisible();
    await expectNoHorizontalOverflow(page);
    await expectFullyInsideViewport(page, page.getByTestId('confirm-bot-btn'), 'confirm-bot-btn');
    await page.getByTestId('bot-selector-close-btn').click();

    // 3. Start 2-player game so moves are deterministic and instant
    await page.getByTestId('mode-pass-and-play').click();
    await page.getByTestId('new-game-btn').click();

    await expectNoHorizontalOverflow(page);
    await expect(page.getByTestId('compact-move-strip')).toBeVisible();

    // Board stays full width (360px) with 0 border-radius on mobile
    const board = page.locator('[data-square="a8"]').locator('..');
    const boardMetrics = await board.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return { width: rect.width, height: rect.height, radius: style.borderRadius };
    });
    expect(boardMetrics.width).toBeGreaterThanOrEqual(355);
    expect(boardMetrics.radius).toBe('0px');

    // Every bottom action button must be 100% inside 360x640
    for (const id of [
      'compact-move-strip',
      'resign-btn',
      'takeback-btn',
      'hint-btn',
      'share-pgn-btn',
      'download-pgn-btn',
      'open-setup-btn',
    ]) {
      await expectFullyInsideViewport(page, page.getByTestId(id), id);
    }

    // Play 1. e4 e5 and verify horizontal move strip + full moves modal
    await page.locator('[data-square="e2"]').click();
    await page.locator('[data-square="e4"]').click();
    await page.locator('[data-square="e7"]').click();
    await page.locator('[data-square="e5"]').click();
    await expectFullyInsideViewport(page, page.getByTestId('move-ply-1'), 'move-ply-1');
    await expectFullyInsideViewport(page, page.getByTestId('move-ply-2'), 'move-ply-2');

    // Open full moves modal via compact strip button
    await page.getByTestId('open-play-moves-modal-btn').click();
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');

    // 4. Resign and close game-over modal -> post-game buttons must fit cleanly without clipping
    await page.getByTestId('resign-btn').click();
    await expect(page.getByTestId('game-over-card')).toBeVisible();
    await page.getByTestId('close-game-over-modal-btn').click();

    await expectNoHorizontalOverflow(page);
    await expectFullyInsideViewport(
      page,
      page.getByTestId('reopen-game-over-modal-btn'),
      'reopen-game-over-modal-btn',
    );
    await expectFullyInsideViewport(
      page,
      page.getByTestId('compact-review-game-btn'),
      'compact-review-game-btn',
    );

    // 5. Open ReviewView and verify toolbar fits 360px + overflow menu + uncrushed coach card
    await page.getByTestId('compact-review-game-btn').click();
    await expect(page.getByTestId('review-toolbar')).toBeVisible();
    await expect(page.getByTestId('coach-card')).toBeVisible({ timeout: 25_000 });
    await expectNoHorizontalOverflow(page);

    const toolbarBox = await page.getByTestId('review-toolbar').boundingBox();
    expect(toolbarBox).not.toBeNull();
    if (toolbarBox) {
      expect(toolbarBox.x + toolbarBox.width).toBeLessThanOrEqual(361);
    }

    // Overflow "⋯" menu opens on < 400px
    await page.getByTestId('review-toolbar-more-btn').click();
    await expect(page.getByTestId('review-toolbar-more-menu')).toBeVisible();
    await page.keyboard.press('Escape');

    // Coach card retains readable height (not crushed to 0px)
    const coachBox = await page.getByTestId('coach-card').boundingBox();
    expect(coachBox).not.toBeNull();
    if (coachBox) {
      expect(coachBox.height).toBeGreaterThanOrEqual(80);
    }

    // Action dock buttons fit horizontally without clipping
    await page.getByTestId('review-action-dock').scrollIntoViewIfNeeded();
    for (const id of [
      'coach-retry-btn',
      'show-sequence-btn',
      'review-helper-next-btn',
      'next-key-moment-btn',
    ]) {
      const box = await page.getByTestId(id).boundingBox();
      expect(box, `${id} bounding box`).not.toBeNull();
      if (box) {
        expect(box.x + box.width, `${id} right edge`).toBeLessThanOrEqual(361);
      }
    }
  });

  test('active game still keeps all buttons unclipped at 360x580 (browser address bar open)', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 360, height: 580 });
    await page.goto('/');
    await page.getByTestId('mode-pass-and-play').click();
    await page.getByTestId('new-game-btn').click();

    await expectNoHorizontalOverflow(page);
    for (const id of [
      'compact-move-strip',
      'resign-btn',
      'takeback-btn',
      'hint-btn',
      'share-pgn-btn',
      'download-pgn-btn',
      'open-setup-btn',
    ]) {
      await expectFullyInsideViewport(page, page.getByTestId(id), id);
    }
  });
});
