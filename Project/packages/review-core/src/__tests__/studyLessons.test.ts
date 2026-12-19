import { describe, expect, it } from 'vitest';
import { INITIAL_FEN } from '@chess/chess-core';
import { getStudyPresetById, getStudyPresets, validateStudyLesson } from '../index.js';

describe('studyLessons', () => {
  it('validates all curated pt-BR and en presets with zero illegal/truncated moves', () => {
    for (const locale of ['pt-BR', 'en'] as const) {
      const presets = getStudyPresets(locale);
      expect(presets.length).toBeGreaterThanOrEqual(6);
      for (const lesson of presets) {
        expect(lesson.source).toBe('curated');
        expect(lesson.mainLine.length).toBeGreaterThan(0);
        expect(lesson.truncatedInvalidCount ?? 0).toBe(0);
        for (const step of lesson.mainLine) {
          for (const alt of step.alternatives) {
            expect(alt.steps.length).toBeGreaterThan(0);
          }
        }
      }
    }

    const london = getStudyPresetById('london-system', 'pt-BR');
    expect(london).not.toBeNull();
    expect(london!.eco).toBe('D02');
    expect(london!.mainLine.some((s) => s.san === 'Bf4')).toBe(true);
    expect(london!.mainLine.some((s) => s.alternatives.length > 0)).toBe(true);
  });

  it('cleanly truncates hallucinated illegal moves without throwing', () => {
    const validated = validateStudyLesson(
      {
        id: 'test-ai',
        source: 'ai',
        title: 'Test Lesson',
        topic: 'Test',
        perspective: 'w',
        startingFen: 'invalid-fen-should-fallback',
        mainLine: [
          {
            san: 'd4',
            comment: 'Good opening move',
            alternatives: [
              { label: 'Bad alt', san: 'Qh9', comment: 'Illegal', continuationSan: ['e5'] },
              { label: 'Good alt', san: 'e4', comment: 'Legal', continuationSan: ['e5', 'Zx9'] },
            ],
          },
          { san: 'd5', comment: 'Symmetrical' },
          { san: 'Bf9', comment: 'Illegal move — must stop here' },
          { san: 'Nf3', comment: 'Unreachable after illegal move' },
        ],
      },
      INITIAL_FEN,
    );

    expect(validated.startingFen).toBe(INITIAL_FEN);
    expect(validated.mainLine.map((s) => s.san)).toEqual(['d4', 'd5']);
    expect(validated.truncatedInvalidCount).toBeGreaterThanOrEqual(3);
    // Wait: alt 'Good alt' runs on d4's fenBefore (INITIAL_FEN), so e4 -> e5 is legal
    expect(validated.mainLine[0]!.alternatives).toHaveLength(1);
    expect(validated.mainLine[0]!.alternatives[0]!.steps.map((s) => s.san)).toEqual(['e4', 'e5']);
  });
});

