import { describe, expect, it, vi } from 'vitest';
import {
  ALL_TIME_CONTROL_KEYS,
  TIME_CONTROLS,
  basicGameReviewSchema,
  executeProviderExplain,
  executeProviderListModels,
  formatClockMs,
  getTimeControl,
  isGemini25ThinkingModel,
  isOpenAiReasoningModel,
  timeControlKeySchema,
} from '../index.js';

describe('@chess/contracts', () => {
  it('validates canonical time controls and formats clocks', () => {
    for (const key of ALL_TIME_CONTROL_KEYS) {
      expect(timeControlKeySchema.parse(key)).toBe(key);
      expect(getTimeControl(key)?.key).toBe(key);
    }
    expect(TIME_CONTROLS['3+2'].category).toBe('blitz');
    expect(TIME_CONTROLS.unlimited.rankedAllowed).toBe(false);
    expect(formatClockMs(null)).toBe('∞');
    expect(formatClockMs(185_000)).toBe('3:05');
    expect(formatClockMs(4_300)).toBe('4.3');
  });

  it('preserves opening movesCount and uciMoves in basicGameReviewSchema', () => {
    const parsed = basicGameReviewSchema.parse({
      depth: 8,
      analyzedAt: new Date().toISOString(),
      accuracyWhite: 91.2,
      accuracyBlack: 84.5,
      opening: {
        eco: 'C50',
        name: 'Italian Game',
        movesCount: 6,
        uciMoves: ['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5'],
      },
      moves: [],
      evalGraph: [],
      worstMovesAll: [],
      worstMovesWhite: [],
      worstMovesBlack: [],
    });
    expect(parsed.opening?.movesCount).toBe(6);
    expect(parsed.opening?.uciMoves).toEqual(['e2e4', 'e7e5', 'g1f3', 'b8c6', 'f1c4', 'f8c5']);
  });

  it('detects thinking models and executes Gemini/OpenAI adapters cleanly', async () => {
    expect(isOpenAiReasoningModel('o4-mini')).toBe(true);
    expect(isOpenAiReasoningModel('gpt-4o-mini')).toBe(false);
    expect(isGemini25ThinkingModel('gemini-2.5-flash')).toBe(true);

    const mockFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          candidates: [
            {
              finishReason: 'STOP',
              content: {
                parts: [
                  { text: 'internal thought', thought: true },
                  { text: 'Final coach answer' },
                ],
              },
            },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      ),
    );

    const text = await executeProviderExplain({
      provider: 'gemini',
      apiKey: 'secret-key',
      model: 'gemini-2.5-flash',
      system: 'sys',
      user: 'usr',
      reasoningEffort: 'low',
      fetchImpl: mockFetch,
    });
    expect(text).toBe('Final coach answer');
    expect(mockFetch).toHaveBeenCalledTimes(1);

    const listFetch = vi.fn<typeof fetch>().mockResolvedValueOnce(
      new Response(
        JSON.stringify({
          models: [
            { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/imagen-3.0', supportedGenerationMethods: ['generateContent'] },
          ],
        }),
        { status: 200 },
      ),
    );
    const models = await executeProviderListModels({
      provider: 'gemini',
      apiKey: 'secret-key',
      fetchImpl: listFetch,
    });
    expect(models).toEqual(['gemini-2.5-flash']);
  });
});
