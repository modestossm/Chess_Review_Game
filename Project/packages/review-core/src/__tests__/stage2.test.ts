import { describe, expect, it } from 'vitest';
import { INITIAL_FEN, parsePgnOrFen } from '@chess/chess-core';
import type { PositionAnalysis } from '@chess/engine-adapter';
import { exportAnnotatedPgn } from '../annotatedPgn.js';
import { buildBasicGameReview } from '../basicReview.js';
import { classifyMove, createEmptyCategoryCounts, type MoveCategory } from '../classification.js';
import {
  buildLocalExplanation,
  convertUciPvToSan,
  extractTacticalFacts,
  formatMoveDescription,
} from '../explanations.js';
import { detectOpening } from '../openings.js';
import { classifyGamePhases, computePhaseAccuracies, estimateGameRating } from '../phases.js';

describe('Stage 2 opening book & phases', () => {
  it('detects Italian Game ECO C50 and stops marking book after leaving theory', () => {
    const parsed = parsePgnOrFen('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 1-0');
    const { opening, bookPlies } = detectOpening(parsed.moves, INITIAL_FEN);

    expect(opening).not.toBeNull();
    expect(opening?.eco).toBe('C50');
    expect(opening?.name).toContain('Italian Game');
    expect([...bookPlies]).toEqual([1, 2, 3, 4, 5]);
    expect(bookPlies.has(6)).toBe(false);
  });

  it('does not match opening book from non-standard FEN', () => {
    const parsed = parsePgnOrFen('1. e4 e5');
    const customFen = 'rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1';
    const { opening, bookPlies } = detectOpening(parsed.moves, customFen);

    expect(opening).toBeNull();
    expect(bookPlies.size).toBe(0);
  });

  it('classifies game phases monotonically and excludes book moves from phase accuracy', () => {
    const parsed = parsePgnOrFen(
      '1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. d3 Nf6 5. Bg5 h6 6. Bxf6 Qxf6 7. Nc3 d6 8. Nd5 Qd8 9. c3 O-O 10. O-O Be6',
    );
    const { bookPlies } = detectOpening(parsed.moves);
    const phases = classifyGamePhases(parsed.moves, bookPlies);

    expect(phases[0]).toBe('opening');
    expect(phases.at(-1)).toBe('middlegame');

    const phaseAcc = computePhaseAccuracies([
      { accuracy: 100, category: 'book', phase: 'opening' },
      { accuracy: 80, category: 'good', phase: 'opening' },
      { accuracy: 92, category: 'best', phase: 'middlegame' },
    ]);
    expect(phaseAcc.opening).toBe(80);
    expect(phaseAcc.middlegame).toBe(92);
    expect(phaseAcc.endgame).toBeNull();
  });

  it('estimates bounded game rating monotonically with accuracy and opponent Elo', () => {
    const low = estimateGameRating(55, 800);
    const high = estimateGameRating(95, 800);
    const vsMaster = estimateGameRating(90, 2200);

    expect(low).toBeGreaterThanOrEqual(200);
    expect(high).toBeGreaterThan(low);
    expect(vsMaster).toBeGreaterThan(high);
    expect(estimateGameRating(100, 3200)).toBeLessThanOrEqual(3200);
  });
});

describe('Stage 2 classification, mate handling & tactical explanations', () => {
  it('covers all 10 move categories cleanly', () => {
    const categories: MoveCategory[] = [
      classifyMove({ winBefore: 50, winAfter: 50, winLoss: 0, playedBestMove: false, isBook: true }),
      classifyMove({ winBefore: 55, winAfter: 62, winLoss: 0, playedBestMove: true, isSacrifice: true }),
      classifyMove({ winBefore: 55, winAfter: 55, winLoss: 0, playedBestMove: true, secondBestWin: 38 }),
      classifyMove({ winBefore: 52, winAfter: 52, winLoss: 0, playedBestMove: true }),
      classifyMove({ winBefore: 52, winAfter: 50.5, winLoss: 1.5, playedBestMove: false }),
      classifyMove({ winBefore: 52, winAfter: 48, winLoss: 4, playedBestMove: false }),
      classifyMove({ winBefore: 52, winAfter: 44, winLoss: 8, playedBestMove: false }),
      classifyMove({ winBefore: 52, winAfter: 37, winLoss: 15, playedBestMove: false }),
      classifyMove({ winBefore: 70, winAfter: 58, winLoss: 12, playedBestMove: false, prevOpponentWinLoss: 15 }),
      classifyMove({ winBefore: 55, winAfter: 25, winLoss: 30, playedBestMove: false }),
    ];

    expect(categories).toEqual([
      'book',
      'brilliant',
      'great',
      'best',
      'excellent',
      'good',
      'inaccuracy',
      'mistake',
      'miss',
      'blunder',
    ]);
  });

  it('does not penalize keeping forced mate or moves in already-decided positions', () => {
    expect(
      classifyMove({
        winBefore: 100,
        winAfter: 100,
        winLoss: 0,
        playedBestMove: false,
        evalBefore: { type: 'mate', value: 3 },
        evalAfter: { type: 'mate', value: 5 },
        mover: 'w',
      }),
    ).toBe('good');

    expect(
      classifyMove({
        winBefore: 100,
        winAfter: 72,
        winLoss: 28,
        playedBestMove: false,
        evalBefore: { type: 'mate', value: 2 },
        evalAfter: { type: 'cp', value: 180 },
        mover: 'w',
      }),
    ).toBe('miss');

    expect(
      classifyMove({
        winBefore: 98.5,
        winAfter: 96.2,
        winLoss: 2.3,
        playedBestMove: false,
      }),
    ).toBe('good');
  });

  it('converts UCI PV to SAN, extracts tactical facts, and builds pt-BR/en explanations', () => {
    const parsed = parsePgnOrFen('1. f3 e5 2. g4 Qh4#');
    const pvSan = convertUciPvToSan(INITIAL_FEN, ['e2e4', 'e7e5', 'g1f3']);
    expect(pvSan).toEqual(['e4', 'e5', 'Nf3']);

    const mateMove = parsed.moves[3]!;
    const facts = extractTacticalFacts(mateMove, {
      category: 'best',
      evalBefore: { type: 'mate', value: -1 },
      evalAfter: { type: 'mate', value: -1 },
      bestMoveUci: 'd8h4',
      winBefore: 100,
    });
    expect(facts).toContain('delivers_checkmate');

    const ptText = buildLocalExplanation(
      {
        san: 'Qh4#',
        category: 'best',
        winLoss: 0,
        evalAfter: { type: 'mate', value: -1 },
        tacticalFacts: facts,
      },
      'pt-BR',
    );
    const enText = buildLocalExplanation(
      {
        san: 'Qh4#',
        category: 'best',
        winLoss: 0,
        evalAfter: { type: 'mate', value: -1 },
        tacticalFacts: facts,
      },
      'en',
    );
    expect(ptText).toContain('xeque-mate');
    expect(ptText).toContain('Mover a Dama para h4');
    expect(enText).toContain('checkmate');
    expect(enText).toContain('Moving the Queen to h4');
  });

  it('formats moves with readable piece names and squares in pt-BR and en', () => {
    expect(formatMoveDescription('Qc2', 'pt-BR', true)).toBe('Mover a Dama para c2');
    expect(formatMoveDescription('Qb3', 'pt-BR')).toBe('mover a Dama para b3');
    expect(formatMoveDescription('e4', 'pt-BR', true)).toBe('Mover o Peão para e4');
    expect(formatMoveDescription('Nxe5', 'pt-BR', true)).toBe('Capturar em e5 com o Cavalo');
    expect(formatMoveDescription('exd5', 'pt-BR', true)).toBe('Capturar em d5 com o Peão de e');
    expect(formatMoveDescription('Nbd2', 'pt-BR', true)).toBe('Mover o Cavalo de b para d2');
    expect(formatMoveDescription('e8=Q+', 'pt-BR', true)).toBe('Promover o Peão em e8 para Dama');
    expect(formatMoveDescription('O-O', 'pt-BR')).toBe('fazer o roque curto');
    expect(formatMoveDescription('O-O-O', 'pt-BR')).toBe('fazer o roque grande');
    expect(formatMoveDescription('d1b3', 'pt-BR')).toBe('mover de d1 para b3');

    expect(formatMoveDescription('Qc2', 'en', true)).toBe('Moving the Queen to c2');
    expect(formatMoveDescription('Qb3', 'en')).toBe('moving the Queen to b3');
    expect(formatMoveDescription('e4', 'en', true)).toBe('Moving the Pawn to e4');
    expect(formatMoveDescription('Nxe5', 'en', true)).toBe('Capturing on e5 with the Knight');
    expect(formatMoveDescription('exd5', 'en', true)).toBe('Capturing on d5 with the e-Pawn');
    expect(formatMoveDescription('Nbd2', 'en', true)).toBe('Moving the Knight from b to d2');
    expect(formatMoveDescription('e8=Q', 'en', true)).toBe('Promoting the Pawn on e8 to a Queen');
    expect(formatMoveDescription('O-O', 'en')).toBe('castling kingside');
    expect(formatMoveDescription('O-O-O', 'en')).toBe('castling queenside');
    expect(formatMoveDescription('d1b3', 'en')).toBe('moving from d1 to b3');

    expect(
      buildLocalExplanation(
        {
          san: 'Qc2',
          category: 'mistake',
          winLoss: 10.3,
          bestMoveSan: 'Qb3',
          evalAfter: { type: 'cp', value: -80 },
        },
        'pt-BR',
      ),
    ).toBe(
      'Mover a Dama para c2 é um erro relevante porque perde 10.3% de chance de vitória. O melhor era mover a Dama para b3.',
    );

    expect(
      buildLocalExplanation(
        {
          san: 'Qc2',
          category: 'mistake',
          winLoss: 10.3,
          bestMoveSan: 'Qb3',
          evalAfter: { type: 'cp', value: -80 },
        },
        'en',
      ),
    ).toBe(
      'Moving the Queen to c2 is a mistake because it drops 10.3% winning chances. Best was moving the Queen to b3.',
    );
  });

  it('exports annotated PGN with headers, NAGs, [%eval], and alternative variations', () => {
    const parsed = parsePgnOrFen('1. e4 e5 2. Nf3 Nc6 3. Bc4 Nd4 4. Nxe5 Qg5 1-0');
    const scores = [
      { type: 'cp' as const, value: 25 },
      { type: 'cp' as const, value: 25 },
      { type: 'cp' as const, value: 25 },
      { type: 'cp' as const, value: 30 },
      { type: 'cp' as const, value: 30 },
      { type: 'cp' as const, value: 30 },
      { type: 'cp' as const, value: 180 },
      { type: 'cp' as const, value: -120 },
      { type: 'cp' as const, value: 400 },
    ];
    const analyses: PositionAnalysis[] = scores.map((score, index) => ({
      fen: index === 0 ? INITIAL_FEN : parsed.moves[index - 1]!.fenAfter,
      depth: 12,
      bestMove: index === 6 ? 'd2d3' : index === 7 ? 'd8g5' : 'e2e4',
      lines: [
        {
          multipv: 1,
          depth: 12,
          score,
          pv: index === 6 ? ['d2d3', 'd4f3'] : ['e2e4'],
          bestMove: index === 6 ? 'd2d3' : 'e2e4',
        },
      ],
    }));

    const review = buildBasicGameReview(parsed.moves, analyses, 12, {
      whiteElo: 1400,
      blackElo: 1400,
      multiPv: 2,
    });
    expect(review.phaseAccuracyWhite).toBeDefined();
    expect(review.estimatedRatingWhite).toBeGreaterThan(200);
    expect(review.turningPointPly).not.toBeNull();
    expect(review.keyMomentPlies?.length).toBeGreaterThan(0);

    const pgn = exportAnnotatedPgn(parsed.moves, review, {
      white: 'Alice',
      black: 'Bob',
      result: '1-0',
    });
    expect(pgn).toContain('[ECO "C50"]');
    expect(pgn).toContain('[Opening "Italian Game"]');
    expect(pgn).toContain('[%eval ');
    expect(pgn).toContain('$4');
    expect(pgn).toContain('(4. d3 Nxf3+)');
  });

  it('calibrates category distribution sensibly across reference sample games', () => {
    const samplePgns = [
      '1. e4 e5 2. Nf3 Nc6 3. Bb5 a6 4. Ba4 Nf6 5. O-O Be7',
      '1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O',
      '1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6',
    ];
    const totals = createEmptyCategoryCounts();

    for (const pgn of samplePgns) {
      const parsed = parsePgnOrFen(pgn);
      const analyses: PositionAnalysis[] = [
        {
          fen: INITIAL_FEN,
          depth: 10,
          bestMove: parsed.moves[0]!.uci,
          lines: [{ multipv: 1, depth: 10, score: { type: 'cp', value: 25 }, pv: [parsed.moves[0]!.uci], bestMove: parsed.moves[0]!.uci }],
        },
        ...parsed.moves.map((m, idx) => {
          const nextUci = parsed.moves[idx + 1]?.uci ?? '';
          return {
            fen: m.fenAfter,
            depth: 10,
            bestMove: nextUci || null,
            lines: [
              {
                multipv: 1,
                depth: 10,
                score: { type: 'cp' as const, value: 25 },
                pv: nextUci ? [nextUci] : [],
                bestMove: nextUci,
              },
            ],
          };
        }),
      ];

      const review = buildBasicGameReview(parsed.moves, analyses, 10);
      for (const m of review.moves) {
        if (m.category) {
          totals[m.category] += 1;
        }
      }
    }

    expect(totals.book).toBeGreaterThanOrEqual(20);
    expect(totals.blunder).toBe(0);
  });
});
