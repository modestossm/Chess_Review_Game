import { afterEach, describe, expect, it, vi } from 'vitest';
import { applyMove, INITIAL_FEN } from '@chess/chess-core';
import {
  buildBasicGameReview,
  buildHolisticGameDigest,
  matchGameReferences,
} from '@chess/review-core';
import {
  askStudyPositionWithAi,
  buildAiCoachPrompt,
  buildHolisticGamePrompt,
  buildStudyLessonPrompt,
  completeOpenAiOAuthCallback,
  describeSanMove,
  explainMoveInGameContext,
  explainMoveWithAi,
  extractCandidateMoveFromQuestion,
  extractMovePrefix,
  fetchProviderModels,
  generateHolisticGameReview,
  generateStudyLessonWithAi,
  parseHolisticAiReport,
  type AiCoachConfig,
} from '../aiCoach';

describe('aiCoach service', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('extracts legal candidate moves from both Portuguese and English questions', () => {
    const afterE4E5 = 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2';
    const knightPt = extractCandidateMoveFromQuestion(afterE4E5, 'Por que não jogar Cf3 aqui?');
    expect(knightPt?.san).toBe('Nf3');
    expect(knightPt?.uci).toBe('g1f3');

    const bishopEn = extractCandidateMoveFromQuestion(
      'rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2',
      'What about Nc6?',
    );
    expect(bishopEn?.san).toBe('Nc6');
    expect(bishopEn?.uci).toBe('b8c6');

    expect(extractCandidateMoveFromQuestion(INITIAL_FEN, 'E se jogar Cf6?')).toBeNull();
  });

  it('builds grounded prompt and dispatches OpenAI-compatible and Gemini requests', async () => {
    const sampleMove = {
      ply: 3,
      moveNumber: 2,
      color: 'w' as const,
      san: 'Qh5',
      uci: 'd1h5',
      fenBefore: 'rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2',
      fenAfter: 'rnbqkbnr/pppp1ppp/8/4p2Q/4P3/8/PPPP1PPP/RNB1KBNR b KQkq - 1 2',
      bestMoveUci: 'g1f3',
      bestMoveSan: 'Nf3',
      pvSan: ['Nf3', 'Nc6'],
      evalBefore: { type: 'cp' as const, value: 25 },
      evalAfter: { type: 'cp' as const, value: -10 },
      winBefore: 52.3,
      winAfter: 49.1,
      winLoss: 3.2,
      accuracy: 87.3,
      category: 'good' as const,
    };

    const prompt = buildAiCoachPrompt({
      move: sampleMove,
      locale: 'pt-BR',
      tone: 'didactic',
      question: 'Por que não jogar Cf3?',
      candidateVerification: {
        candidateSan: 'Nf3',
        candidateEval: '+0.3',
        candidateLineSan: ['Nf3', 'Nc6'],
      },
    });
    expect(prompt.user).toContain('PLAYED_MOVE: 2. Qh5');
    expect(prompt.user).toContain('USER_CANDIDATE_VERIFIED_BY_STOCKFISH: Nf3');

    const fetchMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        choices: [{ message: { content: 'Cf3 desenvolve o cavalo atacando e5.' } }],
      }),
    });
    vi.stubGlobal('fetch', fetchMock);

    const openaiCfg: AiCoachConfig = {
      provider: 'custom',
      apiKey: '',
      model: 'llama3.2',
      baseUrl: 'http://localhost:11434/v1',
      tone: 'casual',
    };
    const res = await explainMoveWithAi(
      { move: sampleMove, locale: 'pt-BR', tone: 'casual' },
      openaiCfg,
    );
    expect(res.generatedByAi).toBe(true);
    expect(res.text).toContain('Cf3');
    expect(fetchMock).toHaveBeenCalledWith(
      'http://localhost:11434/v1/chat/completions',
      expect.objectContaining({ method: 'POST' }),
    );

    const geminiMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [{ content: { parts: [{ text: 'Nf3 develops with tempo.' }] } }],
      }),
    });
    vi.stubGlobal('fetch', geminiMock);
    const geminiCfg: AiCoachConfig = {
      provider: 'gemini',
      apiKey: 'AIzaTestKey',
      model: 'gemini-2.0-flash',
      baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
      tone: 'didactic',
    };
    const gRes = await explainMoveWithAi(
      { move: sampleMove, locale: 'en', tone: 'didactic' },
      geminiCfg,
    );
    expect(gRes.text).toContain('Nf3');
  });

  it('routes through stateless CORS proxy via header without putting key in body', async () => {
    const sampleMove = {
      ply: 1,
      moveNumber: 1,
      color: 'w' as const,
      san: 'e4',
      uci: 'e2e4',
      fenBefore: INITIAL_FEN,
      fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      bestMoveUci: 'e2e4',
      bestMoveSan: 'e4',
      evalBefore: { type: 'cp' as const, value: 20 },
      evalAfter: { type: 'cp' as const, value: 25 },
      winBefore: 51.8,
      winAfter: 52.3,
      winLoss: 0,
      accuracy: 100,
      category: 'best' as const,
    };

    const proxyMock = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ text: 'Controls the center.', generatedByAi: true }),
    });
    vi.stubGlobal('fetch', proxyMock);

    const cfg: AiCoachConfig = {
      provider: 'anthropic',
      apiKey: 'sk-ant-proxy-secret',
      model: 'claude-3-5-haiku-latest',
      baseUrl: 'https://api.anthropic.com/v1',
      tone: 'didactic',
      useCorsProxy: true,
    };

    const res = await explainMoveWithAi(
      { move: sampleMove, locale: 'en', tone: 'didactic' },
      cfg,
    );
    expect(res.text).toBe('Controls the center.');
    expect(proxyMock).toHaveBeenCalledWith(
      '/api/ai/proxy/explain',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({
          'x-provider-api-key': 'sk-ant-proxy-secret',
        }),
      }),
    );
    const callInit = proxyMock.mock.calls[0]?.[1] as { body: string };
    expect(callInit.body).not.toContain('sk-ant-proxy-secret');
  });

  it('validates CSRF state and completes OpenAI OAuth PKCE callback in browser storage', async () => {
    const store = new Map<string, string>();
    const session = new Map<string, string>();
    vi.stubGlobal('window', {
      location: { origin: 'http://localhost:5173', pathname: '/' },
      localStorage: {
        getItem: (k: string) => store.get(k) ?? null,
        setItem: (k: string, v: string) => store.set(k, v),
      },
      sessionStorage: {
        getItem: (k: string) => session.get(k) ?? null,
        setItem: (k: string, v: string) => session.set(k, v),
        removeItem: (k: string) => session.delete(k),
      },
    });

    session.set('chess-review-openai-pkce-verifier', 'verifier-xyz');
    session.set('chess-review-openai-pkce-state', 'state-123');

    await expect(
      completeOpenAiOAuthCallback('code-1', 'wrong-state', {
        enabled: true,
        clientId: 'oaiapp_123',
        authorizeUrl: 'https://auth.openai.com/oauth/authorize',
        tokenUrl: 'https://auth.openai.com/oauth/token',
        scopes: 'openid profile model.request',
      }),
    ).rejects.toThrow(/state/i);

    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({ access_token: 'oa_token_abc' }),
      }),
    );

    const saved = await completeOpenAiOAuthCallback('code-1', 'state-123', {
      enabled: true,
      clientId: 'oaiapp_123',
      authorizeUrl: 'https://auth.openai.com/oauth/authorize',
      tokenUrl: 'https://auth.openai.com/oauth/token',
      scopes: 'openid profile model.request',
    });
    expect(saved.provider).toBe('openai_oauth');
    expect(saved.apiKey).toBe('oa_token_abc');
  });

  it('fetches available models directly from provider and via CORS proxy', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({
        ok: true,
        json: async () => ({
          data: [{ id: 'gpt-4o-mini' }, { id: 'gpt-4.1' }, { id: 'dall-e-3' }],
        }),
      }),
    );

    const openaiModels = await fetchProviderModels({
      provider: 'openai',
      apiKey: 'sk-test-123456',
    });
    expect(openaiModels).toEqual(['gpt-4.1', 'gpt-4o-mini']);

    const proxyFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ models: ['claude-3-5-haiku-latest', 'claude-3-7-sonnet-latest'] }),
    });
    vi.stubGlobal('fetch', proxyFetch);

    const proxyModels = await fetchProviderModels({
      provider: 'anthropic',
      apiKey: 'sk-ant-123456',
      useCorsProxy: true,
    });
    expect(proxyModels).toEqual(['claude-3-5-haiku-latest', 'claude-3-7-sonnet-latest']);
    expect(proxyFetch).toHaveBeenCalledWith(
      '/api/ai/proxy/models',
      expect.objectContaining({
        method: 'POST',
        headers: expect.objectContaining({ 'x-provider-api-key': 'sk-ant-123456' }),
      }),
    );
  });

  it('sends reasoning_effort and max_completion_tokens for OpenAI reasoning models and thinkingConfig for Gemini 2.5', async () => {
    const sampleMove = {
      ply: 1,
      moveNumber: 1,
      color: 'w' as const,
      san: 'e4',
      uci: 'e2e4',
      fenBefore: INITIAL_FEN,
      fenAfter: 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1',
      bestMoveUci: 'e2e4',
      bestMoveSan: 'e4',
      evalBefore: { type: 'cp' as const, value: 20 },
      evalAfter: { type: 'cp' as const, value: 25 },
      winBefore: 51.8,
      winAfter: 52.3,
      winLoss: 0,
      accuracy: 100,
      category: 'best' as const,
    };

    const openaiFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({ choices: [{ message: { content: 'Strong central push.' } }] }),
    });
    vi.stubGlobal('fetch', openaiFetch);

    await explainMoveWithAi(
      { move: sampleMove, locale: 'en', tone: 'didactic' },
      {
        provider: 'openai',
        apiKey: 'sk-test',
        model: 'o4-mini',
        baseUrl: 'https://api.openai.com/v1',
        tone: 'didactic',
        reasoningEffort: 'high',
      },
    );
    const openaiBody = JSON.parse((openaiFetch.mock.calls[0]?.[1] as { body: string }).body) as Record<
      string,
      unknown
    >;
    expect(openaiBody.reasoning_effort).toBe('high');
    expect(openaiBody.max_completion_tokens).toBe(900);
    expect(openaiBody.max_tokens).toBeUndefined();
    expect(openaiBody.temperature).toBeUndefined();

    const geminiFetch = vi.fn().mockResolvedValue({
      ok: true,
      json: async () => ({
        candidates: [
          {
            content: {
              parts: [
                { text: 'internal thought', thought: true },
                { text: 'Controls d5 and f5.' },
              ],
            },
          },
        ],
      }),
    });
    vi.stubGlobal('fetch', geminiFetch);

    const gemRes = await explainMoveWithAi(
      { move: sampleMove, locale: 'en', tone: 'didactic' },
      {
        provider: 'gemini',
        apiKey: 'AIzaTest',
        model: 'gemini-2.5-flash',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        tone: 'didactic',
        reasoningEffort: 'medium',
      },
    );
    expect(gemRes.text).toBe('Controls d5 and f5.');
    const gemBody = JSON.parse((geminiFetch.mock.calls[0]?.[1] as { body: string }).body) as {
      generationConfig: { thinkingConfig?: { thinkingBudget: number }; maxOutputTokens: number };
    };
    expect(gemBody.generationConfig.thinkingConfig?.thinkingBudget).toBe(1024);
    expect(gemBody.generationConfig.maxOutputTokens).toBe(8192);

    const neonFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: false,
        status: 400,
        text: async () => '{"error":{"message":"Invalid thinkingConfig"}}',
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          candidates: [
            {
              content: {
                parts: [{ text: 'Opens lines for the bishop and queen.' }],
              },
            },
          ],
        }),
      });
    vi.stubGlobal('fetch', neonFetch);

    const neonRes = await explainMoveWithAi(
      { move: sampleMove, locale: 'en', tone: 'didactic' },
      {
        provider: 'gemini',
        apiKey: 'AIzaTest',
        model: 'gemini-4-neon',
        baseUrl: 'https://generativelanguage.googleapis.com/v1beta',
        tone: 'didactic',
        reasoningEffort: 'high',
      },
    );
    expect(neonRes.text).toBe('Opens lines for the bishop and queen.');
    expect(neonFetch).toHaveBeenCalledTimes(2);
    const firstNeonBody = JSON.parse((neonFetch.mock.calls[0]?.[1] as { body: string }).body) as {
      generationConfig: { thinkingConfig?: { thinkingLevel?: string }; maxOutputTokens: number };
    };
    const retryNeonBody = JSON.parse((neonFetch.mock.calls[1]?.[1] as { body: string }).body) as {
      generationConfig: { thinkingConfig?: unknown; maxOutputTokens: number };
    };
    expect(firstNeonBody.generationConfig.thinkingConfig?.thinkingLevel).toBe('HIGH');
    expect(firstNeonBody.generationConfig.maxOutputTokens).toBe(8192);
    expect(retryNeonBody.generationConfig.thinkingConfig).toBeUndefined();
    expect(retryNeonBody.generationConfig.maxOutputTokens).toBe(8192);
  });

  it('builds holistic prompts, parses fenced JSON safely, distinguishes curated vs AI refs, and batches full coverage', async () => {
    const m1 = applyMove(INITIAL_FEN, 'e4', 1)!;
    const m2 = applyMove(m1.fenAfter, 'e5', 2)!;
    const m3 = applyMove(m2.fenAfter, 'Qh5', 3)!;
    const moves = [m1.move, m2.move, m3.move];
    const analyses = [
      { fen: INITIAL_FEN, depth: 8, bestMove: 'e2e4', lines: [{ multipv: 1, depth: 8, score: { type: 'cp' as const, value: 20 }, bestMove: 'e2e4', pv: ['e2e4'] }] },
      { fen: m1.fenAfter, depth: 8, bestMove: 'e7e5', lines: [{ multipv: 1, depth: 8, score: { type: 'cp' as const, value: 25 }, bestMove: 'e7e5', pv: ['e7e5'] }] },
      { fen: m2.fenAfter, depth: 8, bestMove: 'g1f3', lines: [{ multipv: 1, depth: 8, score: { type: 'cp' as const, value: 20 }, bestMove: 'g1f3', pv: ['g1f3'] }] },
      { fen: m3.fenAfter, depth: 8, bestMove: 'b8c6', lines: [{ multipv: 1, depth: 8, score: { type: 'cp' as const, value: -180 }, bestMove: 'b8c6', pv: ['b8c6'] }] },
    ];
    const review = buildBasicGameReview(moves, analyses, 8);
    const digest = buildHolisticGameDigest(moves, review, {
      whiteName: 'Sam',
      blackName: 'Bot',
      result: '0-1',
    });
    const refs = matchGameReferences(digest);

    const prompt = buildHolisticGamePrompt(digest, refs, { locale: 'pt-BR', tone: 'didactic' });
    expect(prompt.user).toContain('ANNOTATED_TIMELINE');
    expect(prompt.user).toContain('CURATED_VERIFIED_REFERENCES');

    const fencedJson = [
      '```json',
      JSON.stringify({
        headline: 'Dama precoce custou a iniciativa',
        characterTags: ['Abertura'],
        executiveSummary: 'Brancas saíram do plano sólido com Qh5.',
        phases: [{ phase: 'opening', verdict: 'Desvantagem', narrative: 'Perdeu tempos.', keyLesson: 'Desenvolva peças menores primeiro.' }],
        decisiveMoments: [
          { ply: 3, type: 'decisive_blunder', title: '2. Qh5', impact: 'Cedendo iniciativa.', betterIdea: 'Nf3' },
          { ply: 99, type: 'turning_point', title: 'Inválido', impact: 'Deve ser filtrado.' },
        ],
        moveNotes: [{ ply: 3, contextNote: 'Exposição precoce da dama.', connectionToGame: 'Definiu o meio-jogo.' }],
        references: {
          techniques: [
            { name: 'Tempo extra', explanation: 'Regra sugerida pela IA.', relatedPlies: [3, 999] },
          ],
          historicalGames: [
            {
              id: refs.historicalGames[0]!.id,
              title: 'Ignorado',
              meta: 'Ignorado',
              connection: 'Conexão personalizada.',
              takeaway: 'Lição clara.',
            },
            {
              title: 'Partida Extra IA',
              meta: 'Clássica',
              connection: 'Comparação conceitual.',
              takeaway: 'Desenvolvimento importa.',
            },
          ],
        },
        studyPlan: [{ title: 'Princípios', reason: 'Evitar dama precoce.', focusArea: 'opening' }],
      }),
      '```',
    ].join('\n');

    const parsed = parseHolisticAiReport(fencedJson, digest, refs, 'pt-BR');
    expect(parsed.decisiveMoments.map((m) => m.ply)).toEqual([3]);
    expect(parsed.references.historicalGames.some((g) => g.source === 'curated' && g.id === refs.historicalGames[0]!.id)).toBe(true);
    expect(parsed.references.historicalGames.some((g) => g.source === 'ai' && g.title === 'Partida Extra IA')).toBe(true);
    expect(parsed.references.techniques.some((t) => t.source === 'ai' && t.relatedPlies.length === 1 && t.relatedPlies[0] === 3)).toBe(true);

    // Fallback when model returns plain text instead of JSON
    const fallback = parseHolisticAiReport('Texto livre sem JSON.', digest, refs, 'pt-BR');
    expect(fallback.executiveSummary).toBe('Texto livre sem JSON.');
    expect(fallback.references.historicalGames.length).toBeGreaterThan(0);

    // Full coverage mode sends a batch call for remaining plies (1 and 2)
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ choices: [{ message: { content: fencedJson } }] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  moveNotes: [
                    { ply: 1, contextNote: 'Controle central clássico.' },
                    { ply: 2, contextNote: 'Resposta simétrica firme.' },
                  ],
                }),
              },
            },
          ],
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: 'No contexto da partida, Nf3 evitava perder tempos.' } }],
        }),
      });
    vi.stubGlobal('fetch', fetchMock);

    const cfg: AiCoachConfig = {
      provider: 'custom',
      apiKey: '',
      model: 'llama3.2',
      baseUrl: 'http://localhost:11434/v1',
      tone: 'didactic',
    };
    const generated = await generateHolisticGameReview(digest, refs, cfg, {
      locale: 'pt-BR',
      coverageMode: 'full',
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(generated.report.moveNotes.map((n) => n.ply)).toEqual([1, 2, 3]);

    const contextual = await explainMoveInGameContext(
      {
        digest,
        targetMove: digest.moves[2]!,
        reportSummary: generated.report.executiveSummary,
        locale: 'pt-BR',
        tone: 'didactic',
        question: 'Por que não jogar Cf3?',
      },
      cfg,
    );
    expect(contextual.text).toContain('Nf3');
  });

  it('builds study lesson prompts, validates returned moves against chess.js, and grounds study Q&A in FEN + Stockfish lines', async () => {
    const prompt = buildStudyLessonPrompt({
      topic: 'Sistema London',
      perspective: 'w',
      length: 'essential',
      locale: 'pt-BR',
      tone: 'didactic',
    });
    expect(prompt.user).toContain('TOPIC: Sistema London');
    expect(prompt.system).toContain('SAN INGLESA');

    const lessonJson = JSON.stringify({
      title: 'Sistema London',
      overview: 'Abertura sólida com Bf4.',
      startingFen: INITIAL_FEN,
      whitePlans: ['Controlar e5'],
      blackPlans: ['Ruptura ...c5'],
      mainLine: [
        { san: 'd4', comment: 'Centro' },
        { san: 'd5', comment: 'Resposta clássica' },
        { san: 'Bf4', comment: 'Lance do London' },
        { san: 'INVALID99', comment: 'Deve truncar aqui' },
      ],
    });

    const mockFetch = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ choices: [{ message: { content: lessonJson } }] }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          choices: [{ message: { content: 'Após ...c5, responda c3 mantendo a pirâmide sólida.' } }],
        }),
      });
    vi.stubGlobal('fetch', mockFetch);

    const cfg: AiCoachConfig = {
      provider: 'custom',
      apiKey: '',
      model: 'llama3.2',
      baseUrl: 'http://localhost:11434/v1',
      tone: 'didactic',
    };

    const generated = await generateStudyLessonWithAi(
      {
        topic: 'Sistema London',
        perspective: 'w',
        length: 'essential',
        locale: 'pt-BR',
        tone: 'didactic',
      },
      cfg,
    );
    expect(generated.lesson.mainLine.map((s) => s.san)).toEqual(['d4', 'd5', 'Bf4']);
    expect(generated.lesson.truncatedInvalidCount).toBe(1);

    const qa = await askStudyPositionWithAi(
      {
        topic: 'Sistema London',
        fen: generated.lesson.mainLine[2]!.fenAfter,
        playedMovesSan: ['d4', 'd5', 'Bf4'],
        perspective: 'w',
        question: 'Como reagir a ...c5?',
        engineLines: [{ evalText: '+0.2', pvSan: ['Nf6', 'e3', 'c5'] }],
        locale: 'pt-BR',
        tone: 'didactic',
      },
      cfg,
    );
    expect(qa.text).toContain('c3');
    const qaBody = JSON.parse((mockFetch.mock.calls[1]?.[1] as { body: string }).body) as {
      messages: Array<{ content: string }>;
    };
    expect(qaBody.messages[1]!.content).toContain('STOCKFISH_TOP_LINES:');
    expect(qaBody.messages[1]!.content).toContain(generated.lesson.mainLine[2]!.fenAfter);

    // Repair malformed/truncated JSON (trailing comma + unescaped newline + missing closing braces)
    const dirtyJson = `\`\`\`json
{
  "title": "Sistema London",
  "overview": "Linha 1
Linha 2",
  "whitePlans": ["Atacar e5",],
  "mainLine": [
    { "san": "d4", "comment": "Centro sólido", },
    { "san": "d5", "comment": "Bloqueia e4" }
`;
    const dirtyFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ choices: [{ message: { content: dirtyJson } }] }),
    });
    vi.stubGlobal('fetch', dirtyFetch);
    const repaired = await generateStudyLessonWithAi(
      {
        topic: 'Sistema London',
        perspective: 'w',
        length: 'essential',
        locale: 'pt-BR',
        tone: 'didactic',
      },
      cfg,
    );
    expect(repaired.lesson.title).toBe('Sistema London');
    expect(repaired.lesson.overview).toContain('Linha 1');
    expect(repaired.lesson.whitePlans).toEqual(['Atacar e5']);
    expect(repaired.lesson.mainLine.map((s) => s.san)).toEqual(['d4', 'd5']);

    // Unrecoverable raw JSON throws a clear error instead of dumping raw JSON into overview
    const brokenFetch = vi.fn().mockResolvedValueOnce({
      ok: true,
      json: async () => ({ choices: [{ message: { content: '{ "mainLine": : : broken' } }] }),
    });
    vi.stubGlobal('fetch', brokenFetch);
    await expect(
      generateStudyLessonWithAi(
        {
          topic: 'Sistema London',
          perspective: 'w',
          length: 'essential',
          locale: 'pt-BR',
          tone: 'didactic',
        },
        cfg,
      ),
    ).rejects.toThrow(/JSON/i);
  });

  it('describes SAN moves pedagogically in pt-BR and en and includes notation rules in prompts', () => {
    expect(describeSanMove('4...Qb4+', 'pt-BR')).toBe('Dama para b4 (xeque)');
    expect(describeSanMove('...Nxc3', 'pt-BR')).toBe('Cavalo captura em c3');
    expect(describeSanMove('O-O', 'pt-BR')).toBe('Roque curto');
    expect(describeSanMove('O-O-O+', 'pt-BR')).toBe('Roque grande (xeque)');
    expect(describeSanMove('e8=Q#', 'pt-BR')).toBe('Peão para e8 promovendo a Dama (xeque-mate)');
    expect(describeSanMove('5. Bd2', 'en')).toBe('Bishop to d2');
    expect(describeSanMove('Nxc3', 'en')).toBe('Knight takes on c3');
    expect(extractMovePrefix('4...Qb4+')).toBe('4...');
    expect(extractMovePrefix('5. Qd2')).toBe('5.');
    expect(extractMovePrefix('Nf3')).toBe('');

    const studyPromptPt = buildStudyLessonPrompt({
      topic: 'Garfos',
      perspective: 'w',
      length: 'essential',
      locale: 'pt-BR',
      tone: 'didactic',
    });
    expect(studyPromptPt.system).toContain('NOTAÇÃO DIDÁTICA');
    expect(studyPromptPt.system).toContain('entre parênteses');

    const studyPromptEn = buildStudyLessonPrompt({
      topic: 'Forks',
      perspective: 'w',
      length: 'essential',
      locale: 'en',
      tone: 'didactic',
    });
    expect(studyPromptEn.system).toContain('PEDAGOGICAL NOTATION IN PROSE');
  });
});
