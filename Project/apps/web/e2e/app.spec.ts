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

    await expect(page.getByTestId('play-setup-card')).toBeVisible();
    await expect(page.getByTestId('play-moves-panel')).toHaveCount(0);

    await page.getByTestId('open-bot-selector-btn').click();
    await expect(page.getByTestId('bot-selector-modal')).toBeVisible();
    await page.getByTestId('bot-card-bot-400').click();
    await page.getByTestId('confirm-bot-btn').click();
    await expect(page.getByTestId('bot-selector-modal')).toHaveCount(0);
    await page.getByTestId('new-game-btn').click();

    await expect(page.getByTestId('play-setup-card')).toHaveCount(0);
    await expect(page.getByTestId('open-bot-selector-btn')).toHaveCount(0);
    await expect(page.getByTestId('play-moves-panel')).toBeVisible();

    // Bot portrait and read-only human player avatar slot during the match
    const botAvatar = page.getByTestId('bot-avatar-img');
    await expect(botAvatar).toBeVisible();
    await expect(botAvatar).toHaveAttribute('src', /^(data:image\/|\/avatars\/bot-default\.png)/);

    await expect(page.getByTestId('player-avatar-slot')).toBeVisible();
    await expect(page.getByTestId('player-avatar-input')).toHaveCount(0);
    await expect(page.getByTestId('clear-player-avatar-btn')).toHaveCount(0);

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
    await expect(page.getByTestId('play-setup-card')).toBeVisible();
    await page.getByTestId('mode-pass-and-play').click();
    await page.getByTestId('new-game-btn').click();
    await expect(page.getByTestId('play-setup-card')).toHaveCount(0);
    await expect(page.getByTestId('play-moves-panel')).toBeVisible();

    // Clicking New game / Setup button returns cleanly to initial options screen
    await page.getByTestId('open-setup-btn').click();
    await expect(page.getByTestId('play-setup-card')).toBeVisible();
    await page.getByTestId('new-game-btn').click();
    await expect(page.getByTestId('play-moves-panel')).toBeVisible();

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
    await expect(page.getByTestId('play-setup-card')).toBeVisible();
    await page.getByTestId('mode-pass-and-play').click();
    await page.getByTestId('new-game-btn').click();
    await expect(page.getByTestId('play-setup-card')).toHaveCount(0);
    await expect(page.getByTestId('play-moves-panel')).toBeVisible();

    // Clicking New game / Setup button returns cleanly to initial options screen
    await page.getByTestId('open-setup-btn').click();
    await expect(page.getByTestId('play-setup-card')).toBeVisible();
    await page.getByTestId('new-game-btn').click();
    await expect(page.getByTestId('play-moves-panel')).toBeVisible();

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

    const cardBox = await statsCard.evaluate((el) => {
      const rect = el.getBoundingClientRect();
      return { x: rect.x, width: rect.width };
    });
    const categoryBoxes = await statsCard
      .locator('[data-testid^="stat-category-"]')
      .evaluateAll((els) =>
        els.map((el) => {
          const rect = el.getBoundingClientRect();
          return { x: rect.x, width: rect.width };
        }),
      );
    expect(categoryBoxes.length).toBe(10);
    const cardCenter = cardBox.x + cardBox.width / 2;
    for (const box of categoryBoxes) {
      expect(Math.abs(box.x - categoryBoxes[0]!.x)).toBeLessThanOrEqual(0.5);
      expect(Math.abs(box.width - categoryBoxes[0]!.width)).toBeLessThanOrEqual(0.5);
      const catCenter = box.x + box.width / 2;
      expect(Math.abs(catCenter - cardCenter)).toBeLessThanOrEqual(1.5);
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
    await expect(page.getByTestId('coach-card')).toBeVisible({ timeout: 30_000 });
    await expect(page.getByTestId('worst-moves-card')).toHaveCount(0);
    await expect(page.locator('[data-square="f2"] svg')).toBeVisible();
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

    await expect(page.getByTestId('play-setup-card')).toBeVisible();
    await page.getByTestId('mode-pass-and-play').click();
    await page.getByTestId('new-game-btn').click();
    await expect(page.getByTestId('play-setup-card')).toHaveCount(0);
    await expect(page.getByTestId('play-moves-panel')).toBeVisible();

    // Clicking New game / Setup button returns cleanly to initial options screen
    await page.getByTestId('open-setup-btn').click();
    await expect(page.getByTestId('play-setup-card')).toBeVisible();
    await page.getByTestId('new-game-btn').click();
    await expect(page.getByTestId('play-moves-panel')).toBeVisible();

    const viewport = page.viewportSize();
    if (viewport && viewport.width < 1280) {
      await expect(page.getByTestId('mobile-tablet-play-footer')).toBeVisible();
      await expect(page.getByTestId('resign-btn')).toBeVisible();
      await expect(page.getByTestId('takeback-btn')).toBeVisible();
      await expect(page.getByTestId('hint-btn')).toBeVisible();
      await expect(page.getByTestId('share-pgn-btn')).toBeVisible();
      await expect(page.getByTestId('download-pgn-btn')).toBeVisible();
      await expect(page.getByTestId('open-setup-btn')).toBeVisible();

      // Test Stockfish Hint arrow
      await page.getByTestId('hint-btn').click();
      await expect(page.getByTestId('best-move-arrow')).toBeVisible({ timeout: 15_000 });

      // Play 1. e4 then test Takeback undo
      await page.locator('[data-square="e2"]').click();
      await page.locator('[data-square="e4"]').click();
      await expect(page.getByTestId('move-ply-1')).toBeVisible();
      await page.getByTestId('takeback-btn').click();
      await expect(page.getByTestId('move-ply-1')).toHaveCount(0);
      await expect(page.locator('[data-square="e2"] svg')).toBeVisible();

      const activeFits = await page.evaluate(
        () => document.documentElement.scrollHeight <= window.innerHeight,
      );
      expect(activeFits).toBe(true);
    }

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
    await expect(page.locator('[data-testid="captured-pieces-w"] svg')).toHaveCount(1);
    await expect(page.getByTestId('material-advantage-w')).toHaveText('+1');

    // 2... Nc6 3. dxc6 (+1 + 3 = +4)
    for (const [from, to] of [
      ['b8', 'c6'],
      ['d5', 'c6'],
    ] as const) {
      await page.locator(`[data-square="${from}"]`).click();
      await page.locator(`[data-square="${to}"]`).click();
    }
    await expect(page.locator('[data-testid="captured-pieces-w"] svg')).toHaveCount(2);
    await expect(page.getByTestId('captured-pieces-w')).not.toContainText('×');
    await expect(page.getByTestId('material-advantage-w')).toHaveText('+4');

    // 3... bxc6 (net +3)
    await page.locator('[data-square="b7"]').click();
    await page.locator('[data-square="c6"]').click();
    await expect(page.getByTestId('material-advantage-w')).toHaveText('+3');
    await expect(page.getByTestId('captured-pieces-b')).toBeVisible();
    await expect(page.locator('[data-testid="captured-pieces-b"] svg')).toHaveCount(1);

    const playFitsAfterCaptures = await page.evaluate(
      () => document.documentElement.scrollHeight <= window.innerHeight,
    );
    expect(playFitsAfterCaptures).toBe(true);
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

    // Wait for Stockfish review to finish, start at ply 0, and verify Coach & no worst-moves card
    await expect(page.getByTestId('coach-card')).toBeVisible({ timeout: 45_000 });
    const viewport = page.viewportSize();
    const toolbarBox = await page
      .getByTestId('review-toolbar')
      .evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
      });
    const depthBox = await page
      .getByTestId('review-depth-select')
      .evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      });
    const exportBox = await page
      .getByTestId('export-annotated-pgn-btn')
      .evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      });
    const movesBox = await page
      .getByTestId('open-moves-modal-btn')
      .evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      });
    if (viewport && viewport.width >= 1024) {
      const boardTop = await page
        .getByTestId('review-board-column')
        .evaluate((el) => el.getBoundingClientRect().top);
      expect(Math.abs(boardTop - toolbarBox.top)).toBeLessThanOrEqual(1);
      expect(toolbarBox.height).toBeLessThanOrEqual(46);
      expect(Math.abs(depthBox.top - exportBox.top)).toBeLessThanOrEqual(4);
    } else {
      expect(toolbarBox.height).toBeLessThanOrEqual(84);
      const statsBox = await page
        .getByTestId('open-stats-modal-btn')
        .evaluate((el) => {
          const r = el.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom };
        });
      expect(Math.abs(movesBox.top - statsBox.top)).toBeLessThanOrEqual(2);
      expect(Math.abs(movesBox.top - exportBox.top)).toBeLessThanOrEqual(2);
      expect(depthBox.bottom).toBeLessThanOrEqual(movesBox.top + 1);
    }
    await expect(page.getByTestId('worst-moves-card')).toHaveCount(0);
    await expect(page.locator('[data-square="e2"] svg')).toBeVisible();
    await expect(page.locator('[data-square="e4"] svg')).toHaveCount(0);

    const reviewFitsViewport = await page.evaluate(
      () => document.documentElement.scrollHeight <= window.innerHeight,
    );
    expect(reviewFitsViewport).toBe(true);

    if (viewport && viewport.width >= 1024) {
      await page.getByTestId('next-ply-btn').click();
      const coachRetryBtn = page.getByTestId('coach-retry-btn');
      await expect(coachRetryBtn).toBeVisible();
      await coachRetryBtn.click();

      await expect(page.getByTestId('retry-panel')).toBeVisible();

      // Play a legal alternative move from initial position (d2 -> d3)
      await page.locator('[data-square="d2"]').click();
      await page.locator('[data-square="d3"]').click();

      await expect(page.getByTestId('retry-feedback')).toBeVisible({ timeout: 20_000 });
      // Wait for bot automatic reply in retry-line
      await expect(page.getByTestId('retry-line')).toContainText('1. d3', { timeout: 20_000 });
      await expect(page.getByTestId('retry-line')).toContainText('1...', { timeout: 20_000 });

      // Continue playing a second move as White (g1 -> f3) and wait for bot reply 2...
      await page.locator('[data-square="g1"]').click();
      await page.locator('[data-square="f3"]').click();
      await expect(page.getByTestId('retry-line')).toContainText('Nf3', { timeout: 20_000 });
      await expect(page.getByTestId('retry-line')).toContainText('2...', { timeout: 20_000 });

      // Advancing to the next move in review exits retry mode automatically
      await page.getByTestId('next-ply-btn').click();
      await expect(page.getByTestId('retry-panel')).toBeHidden();
      await expect(page.locator('[data-square="e5"] svg[viewBox="0 0 45 45"]')).toBeVisible();
    } else {
      await expect(page.getByTestId('coach-retry-btn')).toHaveCount(0);
      const sidebarScroll = await page
        .getByTestId('review-sidebar-container')
        .evaluate((el) => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
      expect(sidebarScroll.scrollHeight).toBeLessThanOrEqual(sidebarScroll.clientHeight + 1);

      for (const id of [
        'review-toolbar',
        'eval-chart-card',
        'coach-card',
        'ai-question-form',
        'review-move-strip',
      ]) {
        const bounds = await page.getByTestId(id).evaluate((el) => ({
          bottom: el.getBoundingClientRect().bottom,
          innerHeight: window.innerHeight,
        }));
        expect(bounds.bottom).toBeLessThanOrEqual(bounds.innerHeight + 1);
      }
    }
  });

  test('toggles language (PT-BR/EN), theme (dark/light), piece style, and opens Licenses page', async ({
    page,
  }) => {
    await page.goto('/');

    // Toggle piece style between Classic (45x45), Sculpted 3D (128x128), and Modern (100x100)
    await expect(page.locator('[data-square="e2"] svg')).toHaveAttribute('viewBox', '0 0 45 45');
    await page.getByTestId('piece-style-sculpted').click();
    await expect(page.locator('[data-square="e2"] svg')).toHaveAttribute('viewBox', '0 0 128 128');
    await page.getByTestId('piece-style-modern').click();
    await expect(page.locator('[data-square="e2"] svg')).toHaveAttribute('viewBox', '0 0 100 100');

    // Toggle theme
    await page.getByTestId('theme-toggle-btn').click();
    await expect(page.locator('html')).toHaveClass(/light/);

    // Toggle language to EN
    await page.getByTestId('lang-toggle-btn').click();
    await expect(page.getByText('2 Players (Pass & Play)')).toBeVisible();
    await expect(page.getByTestId('piece-style-sculpted')).toHaveText('Sculpted 3D');
    await expect(page.getByTestId('piece-style-modern')).toHaveText('Modern');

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

  test('Stage 2 review: EvalBar, board badge, opening, Show sequence, annotated PGN & mocked AI coach', async ({
    page,
  }) => {
    await page.route('**/chat/completions', async (route) => {
      const reqBody = (route.request().postDataJSON?.() ?? {}) as {
        response_format?: { type?: string };
      };
      const isJson = reqBody.response_format?.type === 'json_object';
      const content = isJson
        ? JSON.stringify({
            headline: 'Miniatura tática fulminante (Mate de Légal)',
            characterTags: ['Tática', 'Mate'],
            executiveSummary: 'Brancas puniram a cravada prematura com sacrifício de dama.',
            phases: [
              {
                phase: 'opening',
                verdict: 'Vitória rápida',
                narrative: 'Desenvolvimento ativo levou ao mate.',
                keyLesson: 'Atenção ao ponto f7 antes do roque.',
              },
            ],
            decisiveMoments: [
              {
                ply: 10,
                type: 'decisive_blunder',
                title: '5... Bxd1?',
                impact: 'Abriu caminho para mate forçado em dois lances.',
                betterIdea: 'Nxe5',
              },
            ],
            moveNotes: [
              {
                ply: 9,
                contextNote: 'Inicia a armadilha tática contra f7.',
                connectionToGame: 'Preparou o mate final.',
              },
            ],
            references: {
              openingNote: 'Abertura Italiana clássica.',
              techniques: [],
              historicalGames: [],
            },
            studyPlan: [
              {
                title: 'Padrões de mate em f7',
                reason: 'Reconhecer sacrifícios clássicos.',
                focusArea: 'tactics',
              },
            ],
          })
        : 'No contexto da partida, Cf3 desenvolve com iniciativa e prepara a pressão central.';
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          choices: [{ message: { content } }],
        }),
      });
    });

    await page.goto('/');
    const desktopImport = page.getByTestId('nav-import');
    if (await desktopImport.isVisible()) {
      await desktopImport.click();
    } else {
      await page.getByRole('button', { name: /Importar|Import/i }).click();
    }

    const samplePgn = `
[Event "Stage 2 Review"]
[White "Alice"]
[Black "Bob"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 d6 4. Nc3 Bg4 5. Nxe5 Bxd1 6. Bxf7+ Ke7 7. Nd5# 1-0
`;
    await page.getByTestId('import-pgn-textarea').fill(samplePgn);
    await page.getByTestId('import-open-review-btn').click();

    await expect(page.getByTestId('coach-card')).toBeVisible({ timeout: 45_000 });
    const viewport = page.viewportSize();
    const toolbarBox = await page
      .getByTestId('review-toolbar')
      .evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom, left: r.left, right: r.right, height: r.height };
      });
    const depthBox = await page
      .getByTestId('review-depth-select')
      .evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      });
    const exportBox = await page
      .getByTestId('export-annotated-pgn-btn')
      .evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      });
    const movesBox = await page
      .getByTestId('open-moves-modal-btn')
      .evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      });
    if (viewport && viewport.width >= 1024) {
      const boardTop = await page
        .getByTestId('review-board-column')
        .evaluate((el) => el.getBoundingClientRect().top);
      expect(Math.abs(boardTop - toolbarBox.top)).toBeLessThanOrEqual(1);
      expect(toolbarBox.height).toBeLessThanOrEqual(46);
      expect(Math.abs(depthBox.top - exportBox.top)).toBeLessThanOrEqual(4);
    } else {
      expect(toolbarBox.height).toBeLessThanOrEqual(84);
      const statsBox = await page
        .getByTestId('open-stats-modal-btn')
        .evaluate((el) => {
          const r = el.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom };
        });
      expect(Math.abs(movesBox.top - statsBox.top)).toBeLessThanOrEqual(2);
      expect(Math.abs(movesBox.top - exportBox.top)).toBeLessThanOrEqual(2);
      expect(depthBox.bottom).toBeLessThanOrEqual(movesBox.top + 1);
    }
    await expect(page.getByTestId('eval-bar')).toBeVisible();
    await expect(page.getByTestId('eval-bar-score')).toBeVisible();
    await expect(page.getByTestId('review-opening-badge')).toHaveCount(0);
    await expect(page.getByTestId('eval-chart-card')).toBeVisible();
    const evalChartHeader = page.getByTestId('eval-chart-header');
    const getChartHeaderHeight = () =>
      evalChartHeader.evaluate((el) => el.getBoundingClientRect().height);
    const headerHeight0 = await getChartHeaderHeight();
    expect(headerHeight0).toBeLessThanOrEqual(40);
    await expect(page.getByTestId('coach-card')).toBeVisible();
    await expect(page.getByTestId('ai-response-box')).toHaveCount(0);
    await expect(page.getByTestId('move-local-explanation')).toBeVisible();
    await expect(page.getByTestId('review-mode-switch')).toBeVisible();

    // EvalChart sits above Coach card and Coach card aligns with bottom of step buttons on desktop
    const evalChartTop = await page
      .getByTestId('eval-chart-card')
      .evaluate((el) => el.getBoundingClientRect().top);
    const coachBox = await page
      .getByTestId('coach-card')
      .evaluate((el) => {
        const r = el.getBoundingClientRect();
        return { top: r.top, bottom: r.bottom };
      });
    expect(evalChartTop).toBeLessThan(coachBox.top);
    if (viewport && viewport.width >= 1024) {
      const stepBottom = await page
        .getByTestId('review-step-controls')
        .evaluate((el) => el.getBoundingClientRect().bottom);
      const dockBox = await page
        .getByTestId('review-action-dock')
        .evaluate((el) => {
          const r = el.getBoundingClientRect();
          return { top: r.top, bottom: r.bottom };
        });
      expect(Math.abs(stepBottom - dockBox.bottom)).toBeLessThanOrEqual(2);
      expect(coachBox.bottom).toBeLessThanOrEqual(dockBox.top + 1);
    }

    // Starts at ply 0 (initial position)
    await expect(page.locator('[data-square="e2"] svg')).toBeVisible();
    await expect(page.locator('[data-square="e4"] svg')).toHaveCount(0);

    // On desktop, all 10 categories show inline; on mobile, stats card is behind the Stats modal button
    await expect(page.getByTestId('toggle-all-categories-btn')).toHaveCount(0);
    await expect(page.getByTestId('all-categories-modal')).toHaveCount(0);
    const categories = [
      'brilliant',
      'great',
      'best',
      'excellent',
      'good',
      'book',
      'inaccuracy',
      'mistake',
      'miss',
      'blunder',
    ] as const;

    if (viewport && viewport.width >= 1024) {
      await expect(page.getByTestId('open-stats-modal-btn')).toHaveCount(0);
      const sidebarStatsCard = page.getByTestId('review-stats-card');
      await expect(sidebarStatsCard).toBeVisible();
      await expect(sidebarStatsCard.getByTestId('estimated-rating-white')).toBeVisible();
      await expect(sidebarStatsCard.getByTestId('phase-accuracy-row')).toBeVisible();
      for (const cat of categories) {
        await expect(sidebarStatsCard.getByTestId(`stat-row-${cat}`)).toBeVisible();
      }
      await expect(sidebarStatsCard.getByTestId('stat-icon-good')).toHaveText('B');

      // Filter by category (both colors) and by White only, then clear
      const bookWhite = Number(await sidebarStatsCard.getByTestId('stat-white-book').innerText());
      const bookBlack = Number(await sidebarStatsCard.getByTestId('stat-black-book').innerText());
      const bookTotal = bookWhite + bookBlack;
      expect(bookWhite).toBeGreaterThanOrEqual(2);
      expect(bookBlack).toBeGreaterThanOrEqual(2);

      await sidebarStatsCard.getByTestId('stat-category-book').click();
      await expect(page.getByTestId('active-category-filter-chip')).toBeVisible();
      await expect(page.getByTestId('review-ply-counter')).toHaveText(`1/${bookTotal}`);
      await expect(page.getByTestId('strip-ply-1')).toBeVisible();
      await expect(page.getByTestId('strip-ply-13')).toHaveCount(0);
      await page.getByTestId('next-ply-btn').click();
      await expect(page.getByTestId('review-ply-counter')).toHaveText(`2/${bookTotal}`);
      const filteredStepBottom = await page
        .getByTestId('review-step-controls')
        .evaluate((el) => el.getBoundingClientRect().bottom);
      const filteredDockBottom = await page
        .getByTestId('review-action-dock')
        .evaluate((el) => el.getBoundingClientRect().bottom);
      expect(Math.abs(filteredStepBottom - filteredDockBottom)).toBeLessThanOrEqual(2);

      await sidebarStatsCard.getByTestId('stat-white-book').click();
      await expect(page.getByTestId('review-ply-counter')).toHaveText(`1/${bookWhite}`);

      await page.getByTestId('clear-category-filter-btn').click();
      await expect(page.getByTestId('active-category-filter-chip')).toHaveCount(0);
      await expect(page.getByTestId('review-ply-counter')).toHaveText('1/13');
      await expect(page.getByTestId('strip-ply-13')).toHaveCount(1);
    } else {
      await expect(page.getByTestId('review-stats-card')).toHaveCount(0);
      await page.getByTestId('open-stats-modal-btn').click();
      const statsModal = page.getByTestId('review-stats-modal');
      await expect(statsModal).toBeVisible();
      const modalStatsCard = statsModal.getByTestId('review-stats-card');
      await expect(modalStatsCard).toBeVisible();
      await expect(modalStatsCard.getByTestId('estimated-rating-white')).toBeVisible();
      await expect(modalStatsCard.getByTestId('phase-accuracy-row')).toBeVisible();
      for (const cat of categories) {
        await expect(modalStatsCard.getByTestId(`stat-row-${cat}`)).toBeVisible();
      }
      await expect(modalStatsCard.getByTestId('stat-icon-good')).toHaveText('B');

      const bookWhite = Number(await modalStatsCard.getByTestId('stat-white-book').innerText());
      const bookBlack = Number(await modalStatsCard.getByTestId('stat-black-book').innerText());
      const bookTotal = bookWhite + bookBlack;
      expect(bookWhite).toBeGreaterThanOrEqual(2);
      expect(bookBlack).toBeGreaterThanOrEqual(2);

      // Clicking a category inside mobile stats modal applies filter, closes modal, and jumps to 1st matching ply
      await modalStatsCard.getByTestId('stat-category-book').click();
      await expect(statsModal).toBeHidden();
      await expect(page.getByTestId('mobile-filter-indicator')).toBeVisible();
      await expect(page.getByTestId('active-category-filter-chip')).toBeVisible();
      await expect(page.getByTestId('review-ply-counter')).toHaveText(`1/${bookTotal}`);
      await expect(page.getByTestId('strip-ply-13')).toHaveCount(0);
      await page.getByTestId('next-ply-btn').click();
      await expect(page.getByTestId('review-ply-counter')).toHaveText(`2/${bookTotal}`);

      const filteredSidebarScroll = await page
        .getByTestId('review-sidebar-container')
        .evaluate((el) => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
      expect(filteredSidebarScroll.scrollHeight).toBeLessThanOrEqual(
        filteredSidebarScroll.clientHeight + 1,
      );

      await page.getByTestId('clear-category-filter-btn').click();
      await expect(page.getByTestId('active-category-filter-chip')).toHaveCount(0);
      await expect(page.getByTestId('mobile-filter-indicator')).toHaveCount(0);
      await expect(page.getByTestId('review-ply-counter')).toHaveText('2/13');

      await page.getByTestId('open-stats-modal-btn').click();
      await expect(statsModal).toBeVisible();
      await page.getByTestId('close-stats-modal-btn').click();
      await expect(statsModal).toBeHidden();
      await expect(page.getByTestId('review-stats-card')).toHaveCount(0);
    }

    // Open moves modal, jump to ply 1 (1. e4), verify modal closes and book SVG icon shows
    await page.getByTestId('open-moves-modal-btn').click();
    await expect(page.getByTestId('moves-modal')).toBeVisible();
    await page.getByTestId('move-ply-1').click();
    await expect(page.getByTestId('moves-modal')).toBeHidden();
    await expect(page.getByTestId('board-move-badge')).toHaveAttribute('data-category', 'book');
    await expect(page.locator('[data-testid="board-move-badge"] svg')).toBeVisible();
    await expect(page.getByTestId('review-ply-counter')).toHaveText('1/13');
    const headerHeight1 = await getChartHeaderHeight();
    expect(headerHeight1).toBeLessThanOrEqual(40);
    expect(Math.abs(headerHeight1 - headerHeight0)).toBeLessThanOrEqual(1);

    // Horizontal move strip & helper action dock buttons (4 helper buttons on desktop only)
    await expect(page.getByTestId('review-move-strip')).toBeVisible();
    if (viewport && viewport.width >= 1024) {
      for (const id of [
        'coach-retry-btn',
        'show-sequence-btn',
        'review-helper-next-btn',
        'next-key-moment-btn',
      ]) {
        const box = await page.getByTestId(id).evaluate((el) => {
          const r = el.getBoundingClientRect();
          return { left: r.left, right: r.right, innerWidth: window.innerWidth };
        });
        expect(box.left).toBeGreaterThanOrEqual(0);
        expect(box.right).toBeLessThanOrEqual(box.innerWidth + 1);
      }
      await page.getByTestId('review-helper-next-btn').click();
      await expect(page.getByTestId('review-ply-counter')).toHaveText('2/13');
      await expect(page.getByTestId('board-move-badge')).toBeVisible();
      const headerHeight2 = await getChartHeaderHeight();
      expect(headerHeight2).toBeLessThanOrEqual(40);
      expect(Math.abs(headerHeight2 - headerHeight0)).toBeLessThanOrEqual(1);

      await page.getByTestId('next-key-moment-btn').click();
      const afterImportant = await page.getByTestId('review-ply-counter').innerText();
      expect(Number(afterImportant.split('/')[0])).toBeGreaterThan(2);
      const headerHeightImportant = await getChartHeaderHeight();
      expect(headerHeightImportant).toBeLessThanOrEqual(40);
      expect(Math.abs(headerHeightImportant - headerHeight0)).toBeLessThanOrEqual(1);
    } else {
      for (const id of [
        'coach-retry-btn',
        'show-sequence-btn',
        'review-helper-next-btn',
        'next-key-moment-btn',
      ]) {
        await expect(page.getByTestId(id)).toHaveCount(0);
      }
      const sidebarScroll = await page
        .getByTestId('review-sidebar-container')
        .evaluate((el) => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
      expect(sidebarScroll.scrollHeight).toBeLessThanOrEqual(sidebarScroll.clientHeight + 1);
      const stripBounds = await page.getByTestId('review-move-strip').evaluate((el) => ({
        bottom: el.getBoundingClientRect().bottom,
        innerHeight: window.innerHeight,
      }));
      expect(stripBounds.bottom).toBeLessThanOrEqual(stripBounds.innerHeight + 1);

      await page.getByTestId('next-ply-btn').click();
      await expect(page.getByTestId('review-ply-counter')).toHaveText('2/13');
      const headerHeight2 = await getChartHeaderHeight();
      expect(headerHeight2).toBeLessThanOrEqual(40);
      expect(Math.abs(headerHeight2 - headerHeight0)).toBeLessThanOrEqual(1);
    }

    await page.getByTestId('strip-ply-1').click();
    await expect(page.getByTestId('review-ply-counter')).toHaveText('1/13');

    // Navigate using circular review bar buttons and verify counter
    await page.getByTestId('next-ply-btn').click();
    await expect(page.getByTestId('review-ply-counter')).toHaveText('2/13');
    await expect(page.getByTestId('board-move-badge')).toBeVisible();

    await page.getByTestId('last-ply-btn').click();
    await expect(page.getByTestId('review-ply-counter')).toHaveText('13/13');
    const headerHeight13 = await getChartHeaderHeight();
    expect(headerHeight13).toBeLessThanOrEqual(40);
    expect(Math.abs(headerHeight13 - headerHeight0)).toBeLessThanOrEqual(1);

    await page.getByTestId('prev-ply-btn').click();
    await expect(page.getByTestId('review-ply-counter')).toHaveText('12/13');

    // Show sequence playback (desktop dock only)
    if (viewport && viewport.width >= 1024) {
      await page.getByTestId('show-sequence-btn').click();
      await page.waitForTimeout(300);
      await page.getByTestId('show-sequence-btn').click();
    }

    // Export annotated PGN
    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('export-annotated-pgn-btn').click(),
    ]);
    expect(download.suggestedFilename()).toMatch(/^review-.*\.pgn$/);

    // Configure custom AI endpoint in modal and switch to dedicated holistic AI Review tab
    await page.getByTestId('ai-settings-btn').click();
    await expect(page.getByTestId('ai-config-modal')).toBeVisible();
    await page.getByTestId('ai-provider-select').selectOption('custom');
    await page.getByTestId('ai-base-url-input').fill('https://mock-ai.local/v1');
    await page.getByTestId('ai-config-save-btn').click();

    await page.getByTestId('review-tab-ai').click();
    await expect(page.getByTestId('ai-review-panel')).toBeVisible();
    await page.getByTestId('generate-holistic-ai-btn').click();
    await expect(page.getByTestId('ai-generated-badge')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('ai-report-headline')).toContainText('Légal');

    // Verify isolated sub-tabs: switching to Phases hides Summary
    await page.getByTestId('ai-subtab-phases').click();
    await expect(page.getByTestId('ai-section-phases')).toBeVisible();
    await expect(page.getByTestId('ai-section-summary')).toHaveCount(0);

    // Navigate to ply 1 (1. e4) and confirm persistent active move bubble updates
    await page.getByTestId('first-ply-btn').click();
    await page.getByTestId('next-ply-btn').click();
    await expect(page.getByTestId('active-move-bubble')).toContainText('1. e4');

    // Ask a contextual question verified by Stockfish on ply 1 (1. e4)
    await page.getByTestId('ai-question-input').fill('Por que não jogar Cf3?');
    await page.getByTestId('ai-question-submit').click();
    await expect(page.getByTestId('ai-followup-item')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('ai-followup-item')).toContainText('Nf3');

    // Open Study Lab from Study sub-tab using curated London System preset
    await page.getByTestId('ai-subtab-study').click();
    await page.getByTestId('study-preset-london-system').click();
    await expect(page.getByTestId('study-board-modal')).toBeVisible();
    await expect(page.getByTestId('study-step-bubble')).toBeVisible();
    await page.getByTestId('study-modal-close-btn').click();

    const fitsViewport = await page.evaluate(
      () => document.documentElement.scrollHeight <= window.innerHeight,
    );
    expect(fitsViewport).toBe(true);
  });

  test('bot game retry: entering retry on bot turn lets bot move first while user keeps own color', async ({
    page,
  }) => {
    await page.goto('/');
    await expect(page.getByTestId('play-setup-card')).toBeVisible();
    await expect(page.getByTestId('play-moves-panel')).toHaveCount(0);

    await page.getByTestId('open-bot-selector-btn').click();
    await expect(page.getByTestId('bot-selector-modal')).toBeVisible();
    await page.getByTestId('bot-card-bot-400').click();
    await page.getByTestId('confirm-bot-btn').click();
    await expect(page.getByTestId('bot-selector-modal')).toHaveCount(0);
    await page.getByTestId('new-game-btn').click();

    await expect(page.getByTestId('play-setup-card')).toHaveCount(0);
    await expect(page.getByTestId('open-bot-selector-btn')).toHaveCount(0);
    await expect(page.getByTestId('play-moves-panel')).toBeVisible();

    // Bot portrait and read-only human player avatar slot during the match
    const botAvatar = page.getByTestId('bot-avatar-img');
    await expect(botAvatar).toBeVisible();
    await expect(botAvatar).toHaveAttribute('src', /^(data:image\/|\/avatars\/bot-default\.png)/);

    await expect(page.getByTestId('player-avatar-slot')).toBeVisible();
    await expect(page.getByTestId('player-avatar-input')).toHaveCount(0);
    await expect(page.getByTestId('clear-player-avatar-btn')).toHaveCount(0);

    await page.locator('[data-square="e2"]').click();
    await page.locator('[data-square="e4"]').click();
    await expect(page.getByTestId('move-ply-2')).toBeVisible({ timeout: 20_000 });

    await page.getByTestId('resign-btn').click();
    await expect(page.getByTestId('review-finished-game-btn')).toBeVisible();
    await page.getByTestId('review-finished-game-btn').click();

    await expect(page.getByTestId('coach-card')).toBeVisible({ timeout: 30_000 });

    const botViewport = page.viewportSize();
    if (botViewport && botViewport.width >= 1024) {
      // Step to ply 2 (Black / bot move) and enter retry
      await page.getByTestId('next-ply-btn').click();
      await page.getByTestId('next-ply-btn').click();
      await page.getByTestId('coach-retry-btn').click();
      await expect(page.getByTestId('retry-panel')).toBeVisible();

      // Bot automatically makes its move first (1...)
      await expect(page.getByTestId('retry-line')).toContainText('1...', { timeout: 20_000 });

      // User plays their own White piece (a2 -> a3) and bot responds (2...)
      await page.locator('[data-square="a2"]').click();
      await page.locator('[data-square="a3"]').click();
      await expect(page.getByTestId('retry-line')).toContainText('a3', { timeout: 20_000 });
      await expect(page.getByTestId('retry-line')).toContainText('2...', { timeout: 20_000 });

      // Advancing review exits retry cleanly
      await page.getByTestId('next-ply-btn').click();
      await expect(page.getByTestId('retry-panel')).toBeHidden();
    } else {
      await expect(page.getByTestId('coach-retry-btn')).toHaveCount(0);
      const sidebarScroll = await page
        .getByTestId('review-sidebar-container')
        .evaluate((el) => ({ scrollHeight: el.scrollHeight, clientHeight: el.clientHeight }));
      expect(sidebarScroll.scrollHeight).toBeLessThanOrEqual(sidebarScroll.clientHeight + 1);
      const fitsViewport = await page.evaluate(
        () => document.documentElement.scrollHeight <= window.innerHeight,
      );
      expect(fitsViewport).toBe(true);
    }
  });

  test('keeps piece drag/selection across bot move and cancels if released early', async ({
    page,
  }) => {
    await page.goto('/');
    await page.getByTestId('open-bot-selector-btn').click();
    await page.getByTestId('bot-card-bot-400').click();
    await page.getByTestId('confirm-bot-btn').click();
    await page.getByTestId('new-game-btn').click();
    await expect(page.getByTestId('play-moves-panel')).toBeVisible();

    const g1Box = await page.locator('[data-square="g1"]').boundingBox();
    const f3Box = await page.locator('[data-square="f3"]').boundingBox();
    expect(g1Box).not.toBeNull();
    expect(f3Box).not.toBeNull();
    const g1Center = { x: g1Box!.x + g1Box!.width / 2, y: g1Box!.y + g1Box!.height / 2 };
    const f3Center = { x: f3Box!.x + f3Box!.width / 2, y: f3Box!.y + f3Box!.height / 2 };

    // 1. a3 -> while bot is thinking for ply 2, drag g1->f3 and release early: should cancel cleanly (no premove)
    await page.locator('[data-square="a2"]').click();
    await page.locator('[data-square="a3"]').click();
    await expect(page.getByTestId('move-ply-1')).toBeVisible();

    await page.mouse.move(g1Center.x, g1Center.y);
    await page.mouse.down();
    await page.mouse.move(f3Center.x, f3Center.y, { steps: 5 });
    await page.mouse.up();

    await expect(page.getByTestId('move-ply-2')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[data-square="g1"] svg')).toBeVisible();
    await expect(page.locator('[data-square="f3"] svg')).toHaveCount(0);
    await expect(page.getByTestId('move-ply-3')).toHaveCount(0);

    // 2. h3 -> immediately grab g1, drag over f3, hold until ply 4 arrives, then release: should commit Nf3
    await page.locator('[data-square="h2"]').click();
    await page.locator('[data-square="h3"]').click();
    await expect(page.getByTestId('move-ply-3')).toBeVisible();

    await page.mouse.move(g1Center.x, g1Center.y);
    await page.mouse.down();
    await page.mouse.move(f3Center.x, f3Center.y, { steps: 5 });
    await expect(page.getByTestId('dragged-piece-ghost')).toBeVisible();

    await expect(page.getByTestId('move-ply-4')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByTestId('dragged-piece-ghost')).toBeVisible();

    await page.mouse.up();
    await expect(page.getByTestId('move-ply-5')).toHaveText('Nf3');
    await expect(page.locator('[data-square="f3"] svg')).toBeVisible();

    // 3. Immediately click-select b1 while bot is thinking for ply 6: selection persists after ply 6 arrives
    await page.locator('[data-square="b1"]').click();
    await expect(page.locator('[data-square="b1"]')).toHaveAttribute('data-selected', 'true');
    await expect(page.getByTestId('move-ply-6')).toBeVisible({ timeout: 20_000 });
    await expect(page.locator('[data-square="b1"]')).toHaveAttribute('data-selected', 'true');

    await page.locator('[data-legal-target="true"]').first().click();
    await expect(page.getByTestId('move-ply-7')).toBeVisible();
  });
});
