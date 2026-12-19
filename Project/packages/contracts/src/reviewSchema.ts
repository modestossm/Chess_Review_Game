import { z } from 'zod';

export const sharedAiReportSchema = z.object({
  headline: z.string().max(300),
  characterTags: z.array(z.string().max(80)).max(12),
  executiveSummary: z.string().max(6000),
  whiteAssessment: z.object({
    summary: z.string().max(2000),
    strength: z.string().max(800),
    weakness: z.string().max(800),
  }),
  blackAssessment: z.object({
    summary: z.string().max(2000),
    strength: z.string().max(800),
    weakness: z.string().max(800),
  }),
  phases: z
    .array(
      z.object({
        phase: z.enum(['opening', 'middlegame', 'endgame']),
        verdict: z.string().max(300),
        narrative: z.string().max(3000),
        keyLesson: z.string().max(1000),
      }),
    )
    .max(6),
  decisiveMoments: z
    .array(
      z.object({
        ply: z.number().int().min(1).max(1000),
        type: z.enum([
          'opening_deviation',
          'turning_point',
          'decisive_blunder',
          'missed_win',
          'brilliant_moment',
          'endgame_collapse',
        ]),
        title: z.string().max(300),
        impact: z.string().max(2000),
        betterIdea: z.string().max(1000).optional(),
      }),
    )
    .max(20),
  moveNotes: z
    .array(
      z.object({
        ply: z.number().int().min(1).max(1000),
        contextNote: z.string().max(2000),
        connectionToGame: z.string().max(1000).optional(),
      }),
    )
    .max(500),
  references: z.object({
    openingNote: z.string().max(2000).optional(),
    techniques: z
      .array(
        z.object({
          id: z.string().max(100).optional(),
          name: z.string().max(200),
          explanation: z.string().max(1500),
          relatedPlies: z.array(z.number().int().min(1).max(1000)).max(20),
          source: z.enum(['curated', 'ai']),
        }),
      )
      .max(20),
    historicalGames: z
      .array(
        z.object({
          id: z.string().max(100).optional(),
          title: z.string().max(300),
          meta: z.string().max(300),
          connection: z.string().max(1500),
          takeaway: z.string().max(1000),
          source: z.enum(['curated', 'ai']),
        }),
      )
      .max(12),
  }),
  studyPlan: z
    .array(
      z.object({
        title: z.string().max(200),
        reason: z.string().max(1000),
        focusArea: z.enum(['opening', 'middlegame', 'endgame', 'tactics', 'calculation']),
      }),
    )
    .max(6),
  meta: z.object({
    model: z.string().max(160),
    provider: z.string().max(60),
    tone: z.enum(['didactic', 'casual']),
    coverageMode: z.enum(['hybrid', 'full']),
    locale: z.enum(['pt-BR', 'en']),
    reviewDepth: z.number().int().min(1).max(40),
    createdAt: z.string().max(64),
  }),
});

export type SharedAiReportPayload = z.infer<typeof sharedAiReportSchema>;

const scoreSchema = z.object({
  type: z.enum(['cp', 'mate']),
  value: z.number(),
});

const reviewedMoveSchema = z.object({
  ply: z.number().int().min(1),
  moveNumber: z.number().int().min(1),
  color: z.enum(['w', 'b']),
  san: z.string(),
  uci: z.string(),
  fenBefore: z.string(),
  fenAfter: z.string(),
  bestMoveUci: z.string().nullable(),
  bestMoveSan: z.string().nullable().optional(),
  pvUci: z.array(z.string()).optional(),
  pvSan: z.array(z.string()).optional(),
  secondBestUci: z.string().nullable().optional(),
  secondBestWin: z.number().nullable().optional(),
  evalBefore: scoreSchema,
  evalAfter: scoreSchema,
  winBefore: z.number(),
  winAfter: z.number(),
  winLoss: z.number(),
  accuracy: z.number(),
  category: z
    .enum([
      'book',
      'brilliant',
      'great',
      'best',
      'excellent',
      'good',
      'inaccuracy',
      'mistake',
      'blunder',
      'miss',
    ])
    .optional(),
  phase: z.enum(['opening', 'middlegame', 'endgame']).optional(),
  tacticalFacts: z.array(z.any()).optional(),
});

/**
 * Canonical Zod schema for `BasicGameReview` — preserves `opening.movesCount` and `opening.uciMoves`
 * alongside legacy `ply` compatibility.
 */
export const basicGameReviewSchema = z.object({
  depth: z.number().int().min(1).max(40),
  multiPv: z.number().int().min(1).max(10).optional(),
  analyzedAt: z.string(),
  accuracyWhite: z.number().min(0).max(100),
  accuracyBlack: z.number().min(0).max(100),
  opening: z
    .object({
      eco: z.string(),
      name: z.string(),
      movesCount: z.number().int().min(0).optional(),
      uciMoves: z.array(z.string()).optional(),
      ply: z.number().int().optional(),
    })
    .nullable()
    .optional(),
  phaseAccuracyWhite: z.record(z.any()).optional(),
  phaseAccuracyBlack: z.record(z.any()).optional(),
  estimatedRatingWhite: z.number().optional(),
  estimatedRatingBlack: z.number().optional(),
  keyMomentPlies: z.array(z.number()).optional(),
  turningPointPly: z.number().nullable().optional(),
  summaryWhite: z.record(z.number()).optional(),
  summaryBlack: z.record(z.number()).optional(),
  moves: z.array(reviewedMoveSchema),
  evalGraph: z.array(z.any()),
  worstMovesAll: z.array(z.any()),
  worstMovesWhite: z.array(z.any()),
  worstMovesBlack: z.array(z.any()),
});
