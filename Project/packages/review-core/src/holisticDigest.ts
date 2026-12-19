import { Chess } from 'chess.js';
import type { Color, GameOverReason, MoveRecord, PieceType } from '@chess/chess-core';
import type { NormalizedScore } from '@chess/engine-adapter';
import type { BasicGameReview, ReviewedMove } from './basicReview.js';
import type { MoveCategory } from './classification.js';
import type { TacticalFact } from './explanations.js';
import { formatScore } from './math.js';
import { OPENING_BOOK, type OpeningInfo } from './openings.js';
import type { GamePhase } from './phases.js';

export type EndgameType =
  | 'none'
  | 'pawn'
  | 'rook'
  | 'queen'
  | 'rook_minor'
  | 'same_colored_bishops'
  | 'opposite_colored_bishops'
  | 'bishop_vs_knight'
  | 'minor_piece'
  | 'complex';

export type DecisiveMomentType =
  | 'opening_deviation'
  | 'turning_point'
  | 'decisive_blunder'
  | 'missed_win'
  | 'brilliant_moment'
  | 'endgame_collapse';

export interface PhaseSegment {
  phase: GamePhase;
  startPly: number;
  endPly: number;
  moveRangeLabel: string;
  movesCount: number;
  accuracyWhite: number | null;
  accuracyBlack: number | null;
  blunderWhite: number;
  blunderBlack: number;
  mistakeWhite: number;
  mistakeBlack: number;
  inaccuracyWhite: number;
  inaccuracyBlack: number;
  evalAtStart: NormalizedScore;
  evalAtEnd: NormalizedScore;
  whiteWinStart: number;
  whiteWinEnd: number;
}

export interface KingSafetySummary {
  whiteCastledPly: number | null;
  whiteCastledSide: 'kingside' | 'queenside' | null;
  blackCastledPly: number | null;
  blackCastledSide: 'kingside' | 'queenside' | null;
  oppositeSideCastling: boolean;
  whiteKingStuckInCenter: boolean;
  blackKingStuckInCenter: boolean;
}

export interface DecisiveMomentDigest {
  ply: number;
  moveNumber: number;
  color: Color;
  san: string;
  phase: GamePhase;
  category: MoveCategory;
  type: DecisiveMomentType;
  evalBefore: string;
  evalAfter: string;
  winBefore: number;
  winAfter: number;
  winLoss: number;
  whiteWinSwing: number;
  bestMoveSan: string | null;
  pvSan: string[];
  tacticalFacts: TacticalFact[];
}

export interface CompactMoveDigest {
  ply: number;
  moveNumber: number;
  color: Color;
  label: string;
  san: string;
  phase: GamePhase;
  category: MoveCategory;
  evalBefore: string;
  evalAfter: string;
  winBefore: number;
  winAfter: number;
  winLoss: number;
  bestMoveSan: string | null;
  pvSan: string[];
  tacticalFacts: TacticalFact[];
  isNotable: boolean;
  isPhaseTransition: boolean;
  isOpeningDeviation: boolean;
}

export interface OpeningDeviationDigest {
  eco: string;
  name: string;
  lastBookPly: number;
  deviationPly: number;
  deviationColor: Color;
  deviationSan: string;
  deviationMoveLabel: string;
  expectedBookMoves: string[];
}

export interface HolisticDigestMetadata {
  whiteName?: string;
  blackName?: string;
  result?: '1-0' | '0-1' | '1/2-1/2' | '*';
  reason?: GameOverReason | null;
  humanColor?: Color;
  botElo?: number;
  mode?: string;
}

export interface HolisticGameDigest {
  whiteName: string;
  blackName: string;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  reason: GameOverReason | null;
  humanColor: Color | null;
  botElo: number | null;
  mode: string | null;
  depth: number;
  totalPlies: number;
  totalFullMoves: number;
  accuracyWhite: number;
  accuracyBlack: number;
  estimatedRatingWhite?: number;
  estimatedRatingBlack?: number;
  opening: OpeningInfo | null;
  openingDeviation: OpeningDeviationDigest | null;
  endgameType: EndgameType;
  endgameStartPly: number | null;
  phases: PhaseSegment[];
  kingSafety: KingSafetySummary;
  turningPointPly: number | null;
  decisiveMoments: DecisiveMomentDigest[];
  moves: CompactMoveDigest[];
  notablePlies: number[];
  tacticalMotifCounts: Partial<Record<TacticalFact, number>>;
  tacticalMotifPlies: Partial<Record<TacticalFact, number[]>>;
}

function getMoveLabel(move: Pick<MoveRecord, 'moveNumber' | 'color' | 'san'>): string {
  return `${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san}`;
}

function formatMoveRangeLabel(startPly: number, endPly: number): string {
  const startMove = Math.ceil(startPly / 2);
  const endMove = Math.ceil(endPly / 2);
  return startMove === endMove ? `${startMove}` : `${startMove}–${endMove}`;
}

function averageAccuracy(moves: readonly ReviewedMove[]): number | null {
  const scored = moves.filter((m) => m.category !== 'book');
  if (scored.length === 0) return null;
  const sum = scored.reduce((acc, m) => acc + m.accuracy, 0);
  return Math.round((sum / scored.length) * 10) / 10;
}

/**
 * Determines the dominant endgame archetype from the position where the game entered the endgame.
 */
export function detectEndgameType(
  moves: readonly Pick<MoveRecord, 'ply' | 'fenAfter'>[],
  review: Pick<BasicGameReview, 'moves'>,
): { endgameType: EndgameType; endgameStartPly: number | null } {
  const firstEndgameIdx = review.moves.findIndex((m) => m.phase === 'endgame');
  if (firstEndgameIdx < 0) {
    return { endgameType: 'none', endgameStartPly: null };
  }
  const entryReview = review.moves[firstEndgameIdx]!;
  const entryMove = moves[firstEndgameIdx];
  const fen = entryMove?.fenAfter ?? entryReview.fenAfter;
  const endgameStartPly = entryReview.ply;

  try {
    const chess = new Chess(fen);
    const pieces: Record<Color, Record<PieceType, number>> = {
      w: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
      b: { p: 0, n: 0, b: 0, r: 0, q: 0, k: 0 },
    };
    const bishopSquareColors: Record<Color, Set<'light' | 'dark'>> = {
      w: new Set(),
      b: new Set(),
    };

    const board = chess.board();
    for (let r = 0; r < 8; r += 1) {
      for (let f = 0; f < 8; f += 1) {
        const cell = board[r]?.[f];
        if (!cell) continue;
        pieces[cell.color][cell.type] += 1;
        if (cell.type === 'b') {
          const isLight = (r + f) % 2 === 0;
          bishopSquareColors[cell.color].add(isLight ? 'light' : 'dark');
        }
      }
    }

    const totalQ = pieces.w.q + pieces.b.q;
    const totalR = pieces.w.r + pieces.b.r;
    const totalB = pieces.w.b + pieces.b.b;
    const totalN = pieces.w.n + pieces.b.n;
    const totalMinor = totalB + totalN;

    if (totalQ === 0 && totalR === 0 && totalMinor === 0) {
      return { endgameType: 'pawn', endgameStartPly };
    }
    if (totalQ === 0 && totalR > 0 && totalMinor === 0) {
      return { endgameType: 'rook', endgameStartPly };
    }
    if (totalQ > 0 && totalR === 0 && totalMinor === 0) {
      return { endgameType: 'queen', endgameStartPly };
    }
    if (totalQ === 0 && totalR > 0 && totalMinor > 0) {
      return { endgameType: 'rook_minor', endgameStartPly };
    }
    if (totalQ === 0 && totalR === 0 && totalB > 0 && totalN === 0) {
      if (pieces.w.b === 1 && pieces.b.b === 1) {
        const wColor = [...bishopSquareColors.w][0];
        const bColor = [...bishopSquareColors.b][0];
        if (wColor && bColor) {
          return {
            endgameType: wColor === bColor ? 'same_colored_bishops' : 'opposite_colored_bishops',
            endgameStartPly,
          };
        }
      }
      return { endgameType: 'same_colored_bishops', endgameStartPly };
    }
    if (totalQ === 0 && totalR === 0 && totalB > 0 && totalN > 0) {
      return { endgameType: 'bishop_vs_knight', endgameStartPly };
    }
    if (totalQ === 0 && totalR === 0 && totalMinor > 0) {
      return { endgameType: 'minor_piece', endgameStartPly };
    }
    return { endgameType: 'complex', endgameStartPly };
  } catch {
    return { endgameType: 'complex', endgameStartPly };
  }
}

function detectOpeningDeviation(
  moves: readonly Pick<MoveRecord, 'ply' | 'moveNumber' | 'color' | 'san' | 'uci'>[],
  review: Pick<BasicGameReview, 'opening' | 'moves'>,
): OpeningDeviationDigest | null {
  const opening = review.opening;
  if (!opening) {
    return null;
  }
  const lastBookIdx = (() => {
    let idx = -1;
    for (let i = 0; i < review.moves.length; i += 1) {
      if (review.moves[i]?.category === 'book') {
        idx = i;
      } else {
        break;
      }
    }
    return idx;
  })();

  const deviationIdx = lastBookIdx + 1;
  if (deviationIdx < 0 || deviationIdx >= moves.length) {
    return null;
  }
  const devMove = moves[deviationIdx]!;
  const matchedPrefix = moves.slice(0, deviationIdx).map((m) => m.uci);
  const expectedBookMoves: string[] = [];
  for (const entry of OPENING_BOOK) {
    if (entry.uci.length <= deviationIdx) continue;
    const matches = matchedPrefix.every((u, i) => entry.uci[i] === u);
    if (matches) {
      const nextUci = entry.uci[deviationIdx]!;
      if (!expectedBookMoves.includes(nextUci)) {
        expectedBookMoves.push(nextUci);
      }
    }
  }

  return {
    eco: opening.eco,
    name: opening.name,
    lastBookPly: lastBookIdx >= 0 ? review.moves[lastBookIdx]!.ply : 0,
    deviationPly: devMove.ply,
    deviationColor: devMove.color,
    deviationSan: devMove.san,
    deviationMoveLabel: getMoveLabel(devMove),
    expectedBookMoves: expectedBookMoves.slice(0, 3),
  };
}

function detectKingSafety(
  moves: readonly Pick<MoveRecord, 'ply' | 'color' | 'flags'>[],
  review: Pick<BasicGameReview, 'moves'>,
): KingSafetySummary {
  let whiteCastledPly: number | null = null;
  let whiteCastledSide: 'kingside' | 'queenside' | null = null;
  let blackCastledPly: number | null = null;
  let blackCastledSide: 'kingside' | 'queenside' | null = null;

  for (const move of moves) {
    if (move.flags.includes('k') || move.flags.includes('q')) {
      const side: 'kingside' | 'queenside' = move.flags.includes('k') ? 'kingside' : 'queenside';
      if (move.color === 'w' && whiteCastledPly === null) {
        whiteCastledPly = move.ply;
        whiteCastledSide = side;
      } else if (move.color === 'b' && blackCastledPly === null) {
        blackCastledPly = move.ply;
        blackCastledSide = side;
      }
    }
  }

  const reachedMiddlegame = review.moves.some((m) => m.phase === 'middlegame' && m.ply >= 20);
  return {
    whiteCastledPly,
    whiteCastledSide,
    blackCastledPly,
    blackCastledSide,
    oppositeSideCastling: Boolean(
      whiteCastledSide && blackCastledSide && whiteCastledSide !== blackCastledSide,
    ),
    whiteKingStuckInCenter: reachedMiddlegame && whiteCastledPly === null,
    blackKingStuckInCenter: reachedMiddlegame && blackCastledPly === null,
  };
}

function buildPhaseSegments(review: BasicGameReview): PhaseSegment[] {
  const segments: PhaseSegment[] = [];
  if (review.moves.length === 0) return segments;

  let groupStartIdx = 0;
  for (let i = 1; i <= review.moves.length; i += 1) {
    const prevPhase = review.moves[i - 1]?.phase ?? 'middlegame';
    const curPhase = i < review.moves.length ? (review.moves[i]?.phase ?? 'middlegame') : null;
    if (curPhase === prevPhase) continue;

    const slice = review.moves.slice(groupStartIdx, i);
    const whiteSlice = slice.filter((m) => m.color === 'w');
    const blackSlice = slice.filter((m) => m.color === 'b');
    const startPly = slice[0]!.ply;
    const endPly = slice[slice.length - 1]!.ply;
    const evalBeforePt = review.evalGraph.find((p) => p.ply === startPly - 1);
    const evalAfterPt = review.evalGraph.find((p) => p.ply === endPly);

    segments.push({
      phase: prevPhase,
      startPly,
      endPly,
      moveRangeLabel: formatMoveRangeLabel(startPly, endPly),
      movesCount: slice.length,
      accuracyWhite: averageAccuracy(whiteSlice),
      accuracyBlack: averageAccuracy(blackSlice),
      blunderWhite: whiteSlice.filter((m) => m.category === 'blunder').length,
      blunderBlack: blackSlice.filter((m) => m.category === 'blunder').length,
      mistakeWhite: whiteSlice.filter((m) => m.category === 'mistake' || m.category === 'miss').length,
      mistakeBlack: blackSlice.filter((m) => m.category === 'mistake' || m.category === 'miss').length,
      inaccuracyWhite: whiteSlice.filter((m) => m.category === 'inaccuracy').length,
      inaccuracyBlack: blackSlice.filter((m) => m.category === 'inaccuracy').length,
      evalAtStart: evalBeforePt?.score ?? slice[0]!.evalBefore,
      evalAtEnd: evalAfterPt?.score ?? slice[slice.length - 1]!.evalAfter,
      whiteWinStart: evalBeforePt?.whiteWinPercent ?? 50,
      whiteWinEnd: evalAfterPt?.whiteWinPercent ?? 50,
    });

    groupStartIdx = i;
  }

  return segments;
}

const NOTABLE_CATEGORIES = new Set<MoveCategory>([
  'brilliant',
  'great',
  'inaccuracy',
  'mistake',
  'miss',
  'blunder',
]);

/**
 * Builds a complete, deterministic whole-game digest from Stockfish review output,
 * powering both holistic AI coaching prompts and UI previews.
 */
export function buildHolisticGameDigest(
  moves: readonly MoveRecord[],
  review: BasicGameReview,
  meta: HolisticDigestMetadata = {},
): HolisticGameDigest {
  const openingDeviation = detectOpeningDeviation(moves, review);
  const { endgameType, endgameStartPly } = detectEndgameType(moves, review);
  const phases = buildPhaseSegments(review);
  const kingSafety = detectKingSafety(moves, review);

  const tacticalMotifCounts: Partial<Record<TacticalFact, number>> = {};
  const tacticalMotifPlies: Partial<Record<TacticalFact, number[]>> = {};
  const compactMoves: CompactMoveDigest[] = [];
  const notablePlies: number[] = [];

  for (let i = 0; i < review.moves.length; i += 1) {
    const rm = review.moves[i]!;
    const prevPhase = i > 0 ? (review.moves[i - 1]?.phase ?? 'opening') : null;
    const phase = rm.phase ?? 'middlegame';
    const category = rm.category ?? 'good';
    const isPhaseTransition = prevPhase !== null && prevPhase !== phase;
    const isOpeningDeviation = openingDeviation?.deviationPly === rm.ply;
    const isTurningPoint = review.turningPointPly === rm.ply;
    const isNotable =
      NOTABLE_CATEGORIES.has(category) ||
      isPhaseTransition ||
      isOpeningDeviation ||
      isTurningPoint;

    if (isNotable) {
      notablePlies.push(rm.ply);
    }

    const facts = rm.tacticalFacts ?? [];
    for (const fact of facts) {
      tacticalMotifCounts[fact] = (tacticalMotifCounts[fact] ?? 0) + 1;
      const list = tacticalMotifPlies[fact] ?? [];
      if (list.length < 6) {
        list.push(rm.ply);
      }
      tacticalMotifPlies[fact] = list;
    }

    compactMoves.push({
      ply: rm.ply,
      moveNumber: rm.moveNumber,
      color: rm.color,
      label: getMoveLabel(rm),
      san: rm.san,
      phase,
      category,
      evalBefore: formatScore(rm.evalBefore),
      evalAfter: formatScore(rm.evalAfter),
      winBefore: rm.winBefore,
      winAfter: rm.winAfter,
      winLoss: rm.winLoss,
      bestMoveSan: rm.bestMoveSan ?? rm.bestMoveUci ?? null,
      pvSan: (rm.pvSan ?? []).slice(0, isNotable ? 5 : 2),
      tacticalFacts: facts,
      isNotable,
      isPhaseTransition,
      isOpeningDeviation,
    });
  }

  // Pick up to 8 decisive moments explaining what won/lost the game
  const momentByPly = new Map<number, DecisiveMomentDigest>();
  const registerMoment = (rm: ReviewedMove, type: DecisiveMomentType) => {
    if (momentByPly.has(rm.ply)) return;
    const prevPt = review.evalGraph.find((p) => p.ply === rm.ply - 1);
    const curPt = review.evalGraph.find((p) => p.ply === rm.ply);
    const whiteWinSwing = Math.round(((curPt?.whiteWinPercent ?? 50) - (prevPt?.whiteWinPercent ?? 50)) * 10) / 10;
    momentByPly.set(rm.ply, {
      ply: rm.ply,
      moveNumber: rm.moveNumber,
      color: rm.color,
      san: rm.san,
      phase: rm.phase ?? 'middlegame',
      category: rm.category ?? 'good',
      type,
      evalBefore: formatScore(rm.evalBefore),
      evalAfter: formatScore(rm.evalAfter),
      winBefore: rm.winBefore,
      winAfter: rm.winAfter,
      winLoss: rm.winLoss,
      whiteWinSwing,
      bestMoveSan: rm.bestMoveSan ?? rm.bestMoveUci ?? null,
      pvSan: (rm.pvSan ?? []).slice(0, 5),
      tacticalFacts: rm.tacticalFacts ?? [],
    });
  };

  if (review.turningPointPly) {
    const tp = review.moves.find((m) => m.ply === review.turningPointPly);
    if (tp) registerMoment(tp, 'turning_point');
  }

  const firstEndgameCollapse = review.moves.find(
    (m) => m.phase === 'endgame' && m.category === 'blunder' && m.winLoss >= 18,
  );
  if (firstEndgameCollapse) {
    registerMoment(firstEndgameCollapse, 'endgame_collapse');
  }

  const sortedByImpact = [...review.moves]
    .filter((m) => m.category !== 'book')
    .sort((a, b) => b.winLoss - a.winLoss);

  for (const m of sortedByImpact) {
    if (momentByPly.size >= 6) break;
    if (m.category === 'blunder' && m.winLoss >= 18) {
      registerMoment(m, 'decisive_blunder');
    } else if (m.category === 'miss' && m.winLoss >= 10) {
      registerMoment(m, 'missed_win');
    } else if (m.category === 'mistake' && m.winLoss >= 15) {
      registerMoment(m, 'decisive_blunder');
    }
  }

  for (const m of review.moves) {
    if (momentByPly.size >= 7) break;
    if (m.category === 'brilliant') {
      registerMoment(m, 'brilliant_moment');
    }
  }

  if (openingDeviation && momentByPly.size < 8) {
    const devRm = review.moves.find((m) => m.ply === openingDeviation.deviationPly);
    if (devRm && devRm.category !== 'best' && devRm.winLoss >= 6) {
      registerMoment(devRm, 'opening_deviation');
    }
  }

  const decisiveMoments = [...momentByPly.values()].sort((a, b) => a.ply - b.ply);

  return {
    whiteName: meta.whiteName ?? 'White',
    blackName: meta.blackName ?? 'Black',
    result: meta.result ?? '*',
    reason: meta.reason ?? null,
    humanColor: meta.humanColor ?? null,
    botElo: meta.botElo ?? null,
    mode: meta.mode ?? null,
    depth: review.depth,
    totalPlies: review.moves.length,
    totalFullMoves: Math.ceil(review.moves.length / 2),
    accuracyWhite: review.accuracyWhite,
    accuracyBlack: review.accuracyBlack,
    estimatedRatingWhite: review.estimatedRatingWhite,
    estimatedRatingBlack: review.estimatedRatingBlack,
    opening: review.opening ?? null,
    openingDeviation,
    endgameType,
    endgameStartPly,
    phases,
    kingSafety,
    turningPointPly: review.turningPointPly ?? null,
    decisiveMoments,
    moves: compactMoves,
    notablePlies,
    tacticalMotifCounts,
    tacticalMotifPlies,
  };
}

/**
 * Formats a compact, grounded textual summary of the entire game suitable for LLM prompts.
 */
export function formatHolisticDigestForPrompt(
  digest: HolisticGameDigest,
  locale: 'pt-BR' | 'en',
  options: { includeAllMoves?: boolean; maxMovesChars?: number } = {},
): string {
  const lines: string[] = [];
  const includeAllMoves = options.includeAllMoves ?? true;
  const maxMovesChars = options.maxMovesChars ?? 16000;

  lines.push(
    `GAME: ${digest.whiteName} (White) vs ${digest.blackName} (Black) | Result: ${digest.result} (${digest.reason ?? 'ongoing'}) | Depth: D${digest.depth} | Total: ${digest.totalFullMoves} moves (${digest.totalPlies} plies)`,
  );
  if (digest.humanColor) {
    lines.push(
      `USER_SIDE: ${digest.humanColor === 'w' ? 'White' : 'Black'}${digest.botElo ? ` (vs Bot Elo ${digest.botElo})` : ''}`,
    );
  }
  lines.push(
    `ACCURACY: White ${digest.accuracyWhite}% (est. ~${digest.estimatedRatingWhite ?? '—'}) | Black ${digest.accuracyBlack}% (est. ~${digest.estimatedRatingBlack ?? '—'})`,
  );

  if (digest.opening) {
    lines.push(`OPENING: ${digest.opening.eco} ${digest.opening.name}`);
  }
  if (digest.openingDeviation) {
    lines.push(
      `OPENING_DEVIATION: ply ${digest.openingDeviation.deviationPly} (${digest.openingDeviation.deviationMoveLabel}, ${digest.openingDeviation.deviationColor === 'w' ? 'White' : 'Black'} left book after ply ${digest.openingDeviation.lastBookPly})`,
    );
  }
  lines.push(
    `ENDGAME_TYPE: ${digest.endgameType}${digest.endgameStartPly ? ` (from ply ${digest.endgameStartPly})` : ''}`,
  );
  lines.push(
    `KING_SAFETY: W_castled=${digest.kingSafety.whiteCastledSide ?? 'no'}${digest.kingSafety.whiteCastledPly ? `@p${digest.kingSafety.whiteCastledPly}` : ''} | B_castled=${digest.kingSafety.blackCastledSide ?? 'no'}${digest.kingSafety.blackCastledPly ? `@p${digest.kingSafety.blackCastledPly}` : ''} | opposite_castling=${digest.kingSafety.oppositeSideCastling} | W_stuck_center=${digest.kingSafety.whiteKingStuckInCenter} | B_stuck_center=${digest.kingSafety.blackKingStuckInCenter}`,
  );

  lines.push('\nPHASES:');
  for (const seg of digest.phases) {
    lines.push(
      `- ${seg.phase.toUpperCase()} (moves ${seg.moveRangeLabel}, plies ${seg.startPly}-${seg.endPly}): acc W=${seg.accuracyWhite ?? '—'}% B=${seg.accuracyBlack ?? '—'}% | blunders W=${seg.blunderWhite} B=${seg.blunderBlack} | mistakes/misses W=${seg.mistakeWhite} B=${seg.mistakeBlack} | eval ${formatScore(seg.evalAtStart)} -> ${formatScore(seg.evalAtEnd)}`,
    );
  }

  if (digest.decisiveMoments.length > 0) {
    lines.push('\nDECISIVE_MOMENTS:');
    for (const dm of digest.decisiveMoments) {
      const pvText = dm.pvSan.length > 0 ? ` | best_line=${dm.pvSan.join(' ')}` : '';
      const factsText = dm.tacticalFacts.length > 0 ? ` | facts=${dm.tacticalFacts.join(',')}` : '';
      lines.push(
        `- ply=${dm.ply} ${dm.moveNumber}${dm.color === 'w' ? '.' : '...'} ${dm.san} [${dm.type}/${dm.phase}/${dm.category}] eval ${dm.evalBefore}->${dm.evalAfter} (winLoss=${dm.winLoss}%, whiteSwing=${dm.whiteWinSwing}%) best=${dm.bestMoveSan ?? '—'}${pvText}${factsText}`,
      );
    }
  }

  const motifEntries = Object.entries(digest.tacticalMotifPlies)
    .filter(([, plies]) => plies && plies.length > 0)
    .map(([k, plies]) => `${k}:[${plies!.join(',')}]`);
  if (motifEntries.length > 0) {
    lines.push(`\nDETECTED_MOTIFS: ${motifEntries.join(' ')}`);
  }

  if (includeAllMoves) {
    lines.push(`\nANNOTATED_TIMELINE (${locale}):`);
    let usedChars = 0;
    for (const m of digest.moves) {
      const mark = m.isNotable ? '*' : '';
      const bestPart =
        m.category !== 'best' && m.category !== 'book' && m.bestMoveSan && m.winLoss >= 4
          ? ` best=${m.bestMoveSan}`
          : '';
      const factPart = m.tacticalFacts.length > 0 && m.isNotable ? ` {${m.tacticalFacts.join(',')}}` : '';
      const line = `p${m.ply}${mark} ${m.label} [${m.phase[0]}/${m.category}] ${m.evalBefore}->${m.evalAfter}${bestPart}${factPart}`;
      if (usedChars + line.length > maxMovesChars) {
        lines.push(`... (truncated after ply ${m.ply - 1})`);
        break;
      }
      lines.push(line);
      usedChars += line.length + 1;
    }
  }

  return lines.join('\n');
}
