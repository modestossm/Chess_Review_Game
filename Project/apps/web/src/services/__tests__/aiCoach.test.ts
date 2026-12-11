import { afterEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_FEN } from '@chess/chess-core';
import {
  buildAiCoachPrompt,
  completeOpenAiOAuthCallback,
  explainMoveWithAi,
  extractCandidateMoveFromQuestion,
  fetchProviderModels,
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
});
