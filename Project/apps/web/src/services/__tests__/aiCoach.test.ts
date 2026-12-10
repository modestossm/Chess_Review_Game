import { afterEach, describe, expect, it, vi } from 'vitest';
import { INITIAL_FEN } from '@chess/chess-core';
import {
  buildAiCoachPrompt,
  explainMoveWithAi,
  extractCandidateMoveFromQuestion,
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
});
