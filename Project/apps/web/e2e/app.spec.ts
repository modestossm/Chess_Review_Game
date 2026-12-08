import { expect, test } from '@playwright/test';

test.describe('Chess Review Game Stage 1 E2E', () => {
  test('plays against Stockfish Elo 400 bot without console errors', async ({ page }) => {
    const errors: string[] = [];
    page.on('pageerror', (err) => errors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        errors.push(msg.text());
      }
    });

    await page.goto('/');
    await expect(page.getByText('Chess Review Game')).toBeVisible();

    await page.getByTestId('bot-elo-select').selectOption('bot-400');
    await page.getByTestId('new-game-btn').click();

    const boardSquare = page.locator('[data-square="a8"]');
    await boardSquare.scrollIntoViewIfNeeded();

    // Play 1. e4 by clicking e2 then e4 (measure right after selecting e2 so auto-scroll already settled)
    await page.locator('[data-square="e2"]').click();
    const yBeforeMove = (await boardSquare.boundingBox())?.y;
    await page.locator('[data-square="e4"]').click();

    const yWhileBotThinking = (await boardSquare.boundingBox())?.y;
    expect(yWhileBotThinking).toBe(yBeforeMove);

    // Confirm white move appears and bot responds with black's first move
    await expect(page.getByTestId('move-ply-1')).toHaveText('e4');
    await expect(page.getByTestId('move-ply-2')).toBeVisible({
      timeout: 20_000,
    });
    const yAfterBotMove = (await boardSquare.boundingBox())?.y;
    expect(yAfterBotMove).toBe(yBeforeMove);

    expect(errors).toEqual([]);
  });

  test('supports 2-player Pass & Play mode with castling', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('mode-pass-and-play').click();
    await page.getByTestId('new-game-btn').click();

    // Quick Italian-like sequence leading to kingside castle: 1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. O-O
    const clicks: [string, string][] = [
      ['e2', 'e4'],
      ['e7', 'e5'],
      ['g1', 'f3'],
      ['b8', 'c6'],
      ['f1', 'c4'],
      ['f8', 'c5'],
      ['e1', 'g1'],
    ];
    for (const [from, to] of clicks) {
      await page.locator(`[data-square="${from}"]`).click();
      await page.locator(`[data-square="${to}"]`).click();
    }

    await expect(page.getByText('O-O')).toBeVisible();
  });

  test('computes and displays post-game move category statistics on checkmate', async ({ page }) => {
    await page.goto('/');
    await page.getByTestId('mode-pass-and-play').click();
    await page.getByTestId('new-game-btn').click();

    // Fool's Mate: 1. f3 e5 2. g4 Qh4#
    const clicks: [string, string][] = [
      ['f2', 'f3'],
      ['e7', 'e5'],
      ['g2', 'g4'],
      ['d8', 'h4'],
    ];
    for (const [from, to] of clicks) {
      await page.locator(`[data-square="${from}"]`).click();
      await page.locator(`[data-square="${to}"]`).click();
    }

    const gameOverCard = page.getByTestId('game-over-card');
    await expect(gameOverCard).toBeVisible();

    const statsCard = gameOverCard.getByTestId('review-stats-card');
    await expect(statsCard).toBeVisible({ timeout: 30_000 });
    await expect(statsCard.getByTestId('accuracy-white-stat')).toBeVisible();
    await expect(statsCard.getByTestId('accuracy-black-stat')).toBeVisible();
    await expect(statsCard.getByTestId('stat-row-best')).toBeVisible();
    await expect(statsCard.getByTestId('stat-row-blunder')).toBeVisible();

    const iconBoxes = await statsCard
      .locator('[data-testid^="stat-icon-"]')
      .evaluateAll((els) =>
        els.map((el) => {
          const rect = el.getBoundingClientRect();
          return { x: rect.x, width: rect.width };
        }),
      );
    expect(iconBoxes.length).toBe(10);
    for (const box of iconBoxes) {
      expect(Math.abs(box.x - iconBoxes[0]!.x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(box.width - iconBoxes[0]!.width)).toBeLessThanOrEqual(0.5);
    }

    const fitsViewport = await page.evaluate(
      () => document.documentElement.scrollHeight <= window.innerHeight,
    );
    expect(fitsViewport).toBe(true);

    // Dismiss modal -> inspect checkmate king badges on unobstructed board -> reopen & review
    await page.getByTestId('close-game-over-modal-btn').click();
    await expect(gameOverCard).toBeHidden();
    await expect(page.getByTestId('checkmate-loser-badge')).toBeVisible();
    await expect(page.getByTestId('checkmate-winner-badge')).toBeVisible();

    await page.getByTestId('reopen-game-over-modal-btn').click();
    await expect(gameOverCard).toBeVisible();
    await page.getByTestId('review-finished-game-btn').click();
    await expect(page.getByTestId('review-stats-card')).toBeVisible();
    await expect(page.getByTestId('worst-moves-card')).toBeVisible();
    const reviewFits = await page.evaluate(
      () => document.documentElement.scrollHeight <= window.innerHeight,
    );
    expect(reviewFits).toBe(true);
  });

  test('fits viewport without vertical scroll and tracks captured material points (+1, +3, net)', async ({
    page,
  }) => {
    await page.goto('/');
    const initialFits = await page.evaluate(
      () => document.documentElement.scrollHeight <= window.innerHeight,
    );
    expect(initialFits).toBe(true);

    await page.getByTestId('mode-pass-and-play').click();
    await page.getByTestId('new-game-btn').click();

    // 1. e4 d5 2. exd5 (+1)
    for (const [from, to] of [
      ['e2', 'e4'],
      ['d7', 'd5'],
      ['e4', 'd5'],
    ] as const) {
      await page.locator(`[data-square="${from}"]`).click();
      await page.locator(`[data-square="${to}"]`).click();
    }
    await expect(page.getByTestId('captured-pieces-w')).toBeVisible();
    await expect(page.getByTestId('material-advantage-w')).toHaveText('+1');

    // 2... Nc6 3. dxc6 (+1 + 3 = +4)
    for (const [from, to] of [
      ['b8', 'c6'],
      ['d5', 'c6'],
    ] as const) {
      await page.locator(`[data-square="${from}"]`).click();
      await page.locator(`[data-square="${to}"]`).click();
    }
    await expect(page.getByTestId('material-advantage-w')).toHaveText('+4');

    // 3... bxc6 (net +3)
    await page.locator('[data-square="b7"]').click();
    await page.locator('[data-square="c6"]').click();
    await expect(page.getByTestId('material-advantage-w')).toHaveText('+3');
    await expect(page.getByTestId('captured-pieces-b')).toBeVisible();
  });

  test('imports PGN, runs Stockfish review, shows 3 worst moves, and evaluates retry alternative', async ({
    page,
  }) => {
    await page.goto('/');

    // Desktop nav or mobile nav import button
    const desktopImport = page.getByTestId('nav-import');
    if (await desktopImport.isVisible()) {
      await desktopImport.click();
    } else {
      await page.getByRole('button', { name: /Importar|Import/i }).click();
    }

    const samplePgn = `
[Event "Test Blunder"]
[White "Player1"]
[Black "Player2"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 d6 4. Nc3 Bg4 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0
`;

    await page.getByTestId('import-pgn-textarea').fill(samplePgn);
    await page.getByTestId('import-open-review-btn').click();

    // Wait for Stockfish review to finish and show stats & worst moves cards
    await expect(page.getByTestId('review-stats-card')).toBeVisible({ timeout: 45_000 });
    await expect(page.getByTestId('worst-moves-card')).toBeVisible();
    const reviewFitsViewport = await page.evaluate(
      () => document.documentElement.scrollHeight <= window.innerHeight,
    );
    expect(reviewFitsViewport).toBe(true);
    const firstRetryBtn = page.locator('[data-testid^="retry-worst-"]').first();
    await expect(firstRetryBtn).toBeVisible();
    await firstRetryBtn.click();

    await expect(page.getByTestId('retry-panel')).toBeVisible();

    // Play a legal alternative move depending on whose turn it is
    const isWhiteTurn = await page
      .getByTestId('retry-panel')
      .textContent()
      .then((txt) => !txt?.includes('...'));

    if (isWhiteTurn) {
      await page.locator('[data-square="d2"]').click();
      await page.locator('[data-square="d3"]').click();
    } else {
      await page.locator('[data-square="a7"]').click();
      await page.locator('[data-square="a6"]').click();
    }

    await expect(page.getByTestId('retry-feedback')).toBeVisible({ timeout: 20_000 });
    await page.getByTestId('back-to-review-btn').click();
    await expect(page.getByTestId('retry-panel')).toBeHidden();
  });

  test('toggles language (PT-BR/EN), theme (dark/light), piece style, and opens Licenses page', async ({
    page,
  }) => {
    await page.goto('/');

    // Toggle piece style between Classic (45x45) and Sculpted 3D (128x128)
    await expect(page.locator('[data-square="e2"] svg')).toHaveAttribute('viewBox', '0 0 45 45');
    await page.getByTestId('piece-style-sculpted').click();
    await expect(page.locator('[data-square="e2"] svg')).toHaveAttribute('viewBox', '0 0 128 128');

    // Toggle theme
    await page.getByTestId('theme-toggle-btn').click();
    await expect(page.locator('html')).toHaveClass(/light/);

    // Toggle language to EN
    await page.getByTestId('lang-toggle-btn').click();
    await expect(page.getByText('2 Players (Pass & Play)')).toBeVisible();
    await expect(page.getByTestId('piece-style-sculpted')).toHaveText('Sculpted 3D');

    // Open Licenses
    const desktopLic = page.getByTestId('nav-licenses');
    if (await desktopLic.isVisible()) {
      await desktopLic.click();
    } else {
      await page.getByRole('button', { name: 'Licenses' }).click();
    }

    await expect(page.getByText('Stockfish (GPLv3)')).toBeVisible();
    await expect(page.getByRole('link', { name: /official-stockfish|Official Stockfish/i })).toBeVisible();
  });
});
