import { Chess } from 'chess.js';
import type { Color, MoveRecord, PieceType, Square } from '@chess/chess-core';
import type { NormalizedScore } from '@chess/engine-adapter';
import type { MoveCategory } from './classification.js';
import { formatScore } from './math.js';
import type { OpeningInfo } from './openings.js';
import type { GamePhase } from './phases.js';

export type TacticalFact =
  | 'book_opening'
  | 'delivers_checkmate'
  | 'finds_forced_mate'
  | 'missed_mate'
  | 'allows_mate'
  | 'material_sacrifice'
  | 'hangs_piece'
  | 'allows_fork'
  | 'wins_material'
  | 'only_move'
  | 'castling'
  | 'promotion'
  | 'check'
  | 'back_rank_threat'
  | 'passed_pawn_push'
  | 'open_file_control'
  | 'endgame_simplification'
  | 'king_safety_risk'
  | 'pin_or_skewer'
  | 'discovered_attack';

const PIECE_VALUES: Record<PieceType, number> = {
  p: 1,
  n: 3,
  b: 3,
  r: 5,
  q: 9,
  k: 0,
};

/**
 * Converts a UCI principal variation into SAN notation starting from `fen`.
 */
export function convertUciPvToSan(
  fen: string,
  pvUci: readonly string[],
  maxPlies: number = 8,
): string[] {
  const result: string[] = [];
  try {
    const chess = new Chess(fen);
    const limit = Math.min(maxPlies, pvUci.length);
    for (let i = 0; i < limit; i += 1) {
      const uci = pvUci[i]!;
      if (uci.length < 4) break;
      const from = uci.slice(0, 2);
      const to = uci.slice(2, 4);
      const promotion = uci.length >= 5 ? (uci[4] as PieceType) : undefined;
      const played = chess.move({ from, to, promotion });
      if (!played) break;
      result.push(played.san);
    }
  } catch {
    // Stop cleanly if PV contains an illegal or truncated move
  }
  return result;
}

function getMoverMate(score: NormalizedScore, mover: Color): number | null {
  if (score.type !== 'mate') {
    return null;
  }
  return mover === 'b' ? -score.value : score.value;
}

function checkAllowsFork(fenAfter: string, replyUci: string, moverColor: Color): boolean {
  if (replyUci.length < 4) return false;
  try {
    const afterReply = new Chess(fenAfter);
    const replyMove = afterReply.move({
      from: replyUci.slice(0, 2),
      to: replyUci.slice(2, 4),
      promotion: replyUci.length >= 5 ? (replyUci[4] as PieceType) : undefined,
    });
    if (!replyMove) return false;

    const givesCheck = afterReply.inCheck();
    const oppColor: Color = moverColor === 'w' ? 'b' : 'w';
    const fenParts = afterReply.fen().split(' ');
    fenParts[1] = oppColor;
    fenParts[3] = '-';

    const probe = new Chess(fenParts.join(' '));
    const attacks = probe
      .moves({ square: replyMove.to as Square, verbose: true })
      .filter((candidate) => Boolean(candidate.captured));

    let targets = givesCheck ? 1 : 0;
    for (const atk of attacks) {
      const targetType = atk.captured as PieceType;
      if (targetType === 'q' || targetType === 'r' || PIECE_VALUES[targetType] >= 3) {
        targets += 1;
      }
    }
    return targets >= 2;
  } catch {
    return false;
  }
}

function checkHangsPiece(
  move: Pick<MoveRecord, 'fenAfter' | 'to' | 'captured'>,
  afterBestReplyUci: string | null | undefined,
): boolean {
  try {
    const chessAfter = new Chess(move.fenAfter);
    if (afterBestReplyUci && afterBestReplyUci.length >= 4) {
      const toSq = afterBestReplyUci.slice(2, 4) as Square;
      const targetPiece = chessAfter.get(toSq);
      const fromSq = afterBestReplyUci.slice(0, 2) as Square;
      const attacker = chessAfter.get(fromSq);
      if (targetPiece && attacker) {
        const targetVal = PIECE_VALUES[targetPiece.type];
        const attackerVal = PIECE_VALUES[attacker.type];
        if (targetVal > attackerVal && targetVal >= 3) {
          return true;
        }
        const replyBoard = new Chess(move.fenAfter);
        replyBoard.move({
          from: fromSq,
          to: toSq,
          promotion:
            afterBestReplyUci.length >= 5 ? (afterBestReplyUci[4] as PieceType) : undefined,
        });
        const canRecapture = replyBoard
          .moves({ verbose: true })
          .some((recap) => recap.to === toSq);
        if (!canRecapture && targetVal >= 1) {
          return true;
        }
      }
    }

    const movedPiece = chessAfter.get(move.to);
    if (!movedPiece) return false;
    const movedVal = PIECE_VALUES[movedPiece.type];
    const captures = chessAfter
      .moves({ verbose: true })
      .filter((c) => c.to === move.to && Boolean(c.captured));
    return captures.some((c) => PIECE_VALUES[c.piece] < movedVal);
  } catch {
    return false;
  }
}

function detectExtendedFacts(
  move: Pick<MoveRecord, 'color' | 'san' | 'flags' | 'promotion' | 'captured' | 'fenAfter' | 'to'>,
  params: ExtractTacticalFactsParams,
  isNegative: boolean,
): TacticalFact[] {
  const extra: TacticalFact[] = [];
  const files = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'];
  try {
    const chessAfter = new Chess(move.fenAfter);
    const board = chessAfter.board();
    const movedPiece = chessAfter.get(move.to);
    const toFileIdx = files.indexOf(move.to[0] ?? '');
    const toRankNum = Number(move.to[1] ?? '0');

    // Open file control: rook placed on a file with zero pawns
    if (movedPiece?.type === 'r' && toFileIdx >= 0 && !isNegative) {
      const hasAnyPawnOnFile = board.some((row) => row[toFileIdx]?.type === 'p');
      if (!hasAnyPawnOnFile) {
        extra.push('open_file_control');
      }
    }

    // Passed pawn push: pawn advanced without enemy pawns on same or adjacent files ahead
    if (movedPiece?.type === 'p' && toFileIdx >= 0 && toRankNum >= 3 && toRankNum <= 6 && !isNegative) {
      const enemyColor: Color = move.color === 'w' ? 'b' : 'w';
      let blocked = false;
      for (let rIdx = 0; rIdx < 8; rIdx += 1) {
        const rankNum = 8 - rIdx;
        const isAhead = move.color === 'w' ? rankNum > toRankNum : rankNum < toRankNum;
        if (!isAhead) continue;
        for (let fIdx = Math.max(0, toFileIdx - 1); fIdx <= Math.min(7, toFileIdx + 1); fIdx += 1) {
          const cell = board[rIdx]?.[fIdx];
          if (cell?.type === 'p' && cell.color === enemyColor) {
            blocked = true;
            break;
          }
        }
        if (blocked) break;
      }
      if (!blocked && ((move.color === 'w' && toRankNum >= 5) || (move.color === 'b' && toRankNum <= 4))) {
        extra.push('passed_pawn_push');
      }
    }

    // Endgame simplification: trading queens or rooks when already ahead
    if (
      !isNegative &&
      params.winBefore >= 60 &&
      (move.captured === 'q' || move.captured === 'r') &&
      movedPiece?.type === move.captured
    ) {
      extra.push('endgame_simplification');
    }

    // King safety risk: pawn push in front of a castled king causing evaluation drop
    if (
      isNegative &&
      (move.san[0] === 'f' || move.san[0] === 'g' || move.san[0] === 'h') &&
      !move.captured &&
      params.evalBefore.type === 'cp'
    ) {
      const backRankIdx = move.color === 'w' ? 7 : 0;
      const kingOnKingside =
        board[backRankIdx]?.[6]?.type === 'k' && board[backRankIdx]?.[6]?.color === move.color;
      if (kingOnKingside) {
        extra.push('king_safety_risk');
      }
    }

    // Back-rank threat: king stuck on back rank behind friendly pawns while mate or big drop happens
    if (isNegative) {
      const backRankIdx = move.color === 'w' ? 7 : 0;
      const pawnRankIdx = move.color === 'w' ? 6 : 1;
      const oppColor: Color = move.color === 'w' ? 'b' : 'w';
      let kingFile = -1;
      for (let f = 0; f < 8; f += 1) {
        const cell = board[backRankIdx]?.[f];
        if (cell?.type === 'k' && cell.color === move.color) {
          kingFile = f;
          break;
        }
      }
      if (kingFile >= 5) {
        const shieldCount = [5, 6, 7].filter(
          (f) => board[pawnRankIdx]?.[f]?.type === 'p' && board[pawnRankIdx]?.[f]?.color === move.color,
        ).length;
        const oppHasHeavyPiece = board.some((row) =>
          row.some((c) => c && c.color === oppColor && (c.type === 'r' || c.type === 'q')),
        );
        if (shieldCount >= 3 && oppHasHeavyPiece && (params.evalAfter.type === 'mate' || params.winBefore >= 40)) {
          const reply = params.afterBestReplyUci;
          const replyRank = reply && reply.length >= 4 ? reply[3] : '';
          if (replyRank === (move.color === 'w' ? '1' : '8')) {
            extra.push('back_rank_threat');
          }
        }
      }
    }

    // Pin or skewer hint: sliding piece check or capture/attack along a line with valuable piece behind
    if (!isNegative && (movedPiece?.type === 'b' || movedPiece?.type === 'r' || movedPiece?.type === 'q')) {
      const oppColor: Color = move.color === 'w' ? 'b' : 'w';
      const dirs: Array<[number, number]> = [];
      if (movedPiece.type === 'r' || movedPiece.type === 'q') {
        dirs.push([1, 0], [-1, 0], [0, 1], [0, -1]);
      }
      if (movedPiece.type === 'b' || movedPiece.type === 'q') {
        dirs.push([1, 1], [1, -1], [-1, 1], [-1, -1]);
      }
      const startRow = 8 - toRankNum;
      for (const [dr, df] of dirs) {
        let firstOpp: { type: PieceType; val: number } | null = null;
        let secondOpp: { type: PieceType; val: number } | null = null;
        for (let step = 1; step < 8; step += 1) {
          const r = startRow + dr * step;
          const f = toFileIdx + df * step;
          if (r < 0 || r > 7 || f < 0 || f > 7) break;
          const cell = board[r]?.[f];
          if (!cell) continue;
          if (cell.color !== oppColor) break;
          const val = cell.type === 'k' ? 100 : PIECE_VALUES[cell.type];
          if (!firstOpp) {
            firstOpp = { type: cell.type, val };
          } else {
            secondOpp = { type: cell.type, val };
            break;
          }
        }
        if (
          firstOpp &&
          secondOpp &&
          firstOpp.val >= 3 &&
          secondOpp.val >= 5 &&
          (secondOpp.val === 100 || secondOpp.val > firstOpp.val || firstOpp.val === 100)
        ) {
          extra.push('pin_or_skewer');
          break;
        }
      }
    }

    // Discovered check: positive move giving check when moved piece does not directly attack the enemy king
    if (!isNegative && move.san.includes('+') && movedPiece && toFileIdx >= 0) {
      const oppColor: Color = move.color === 'w' ? 'b' : 'w';
      let kingRow = -1;
      let kingFile = -1;
      for (let r = 0; r < 8; r += 1) {
        for (let f = 0; f < 8; f += 1) {
          const cell = board[r]?.[f];
          if (cell?.type === 'k' && cell.color === oppColor) {
            kingRow = r;
            kingFile = f;
            break;
          }
        }
        if (kingRow >= 0) break;
      }
      if (kingRow >= 0) {
        const pieceRow = 8 - toRankNum;
        const dr = kingRow - pieceRow;
        const df = kingFile - toFileIdx;
        const absDr = Math.abs(dr);
        const absDf = Math.abs(df);
        let directCheck = false;
        if (movedPiece.type === 'n') {
          directCheck = (absDr === 2 && absDf === 1) || (absDr === 1 && absDf === 2);
        } else if (movedPiece.type === 'p') {
          const forward = move.color === 'w' ? -1 : 1;
          directCheck = dr === forward && absDf === 1;
        } else if (movedPiece.type === 'r' || movedPiece.type === 'b' || movedPiece.type === 'q') {
          const isOrtho = dr === 0 || df === 0;
          const isDiag = absDr === absDf && absDr > 0;
          const aligns =
            (movedPiece.type === 'r' && isOrtho) ||
            (movedPiece.type === 'b' && isDiag) ||
            (movedPiece.type === 'q' && (isOrtho || isDiag));
          if (aligns) {
            const stepR = dr === 0 ? 0 : dr / absDr;
            const stepF = df === 0 ? 0 : df / absDf;
            let clear = true;
            const steps = Math.max(absDr, absDf);
            for (let s = 1; s < steps; s += 1) {
              if (board[pieceRow + stepR * s]?.[toFileIdx + stepF * s]) {
                clear = false;
                break;
              }
            }
            directCheck = clear;
          }
        }
        if (!directCheck) {
          extra.push('discovered_attack');
        }
      }
    }
  } catch {
    // Keep tactical extraction resilient on malformed or edge-case positions
  }
  return extra;
}

export interface ExtractTacticalFactsParams {
  category: MoveCategory;
  evalBefore: NormalizedScore;
  evalAfter: NormalizedScore;
  bestMoveUci: string | null;
  afterBestReplyUci?: string | null;
  isSacrifice?: boolean;
  secondBestWin?: number | null;
  winBefore: number;
}

/**
 * Extracts deterministic tactical facts about a played move from chess rules and engine evaluations.
 */
export function extractTacticalFacts(
  move: Pick<MoveRecord, 'color' | 'san' | 'flags' | 'promotion' | 'captured' | 'fenAfter' | 'to'>,
  params: ExtractTacticalFactsParams,
): TacticalFact[] {
  const facts: TacticalFact[] = [];
  const { category, evalBefore, evalAfter, afterBestReplyUci, isSacrifice, secondBestWin, winBefore } =
    params;

  if (category === 'book') {
    facts.push('book_opening');
  }

  let isMateOnBoard = false;
  try {
    isMateOnBoard = new Chess(move.fenAfter).isCheckmate();
  } catch {
    isMateOnBoard = move.san.includes('#');
  }

  if (isMateOnBoard) {
    facts.push('delivers_checkmate');
  } else if (move.san.includes('+')) {
    facts.push('check');
  }

  const mateBefore = getMoverMate(evalBefore, move.color);
  const mateAfter = getMoverMate(evalAfter, move.color);

  if (!isMateOnBoard && mateAfter !== null && mateAfter > 0) {
    facts.push('finds_forced_mate');
  }
  if (mateBefore !== null && mateBefore > 0 && (mateAfter === null || mateAfter <= 0)) {
    facts.push('missed_mate');
  }
  if (mateAfter !== null && mateAfter < 0 && (mateBefore === null || mateBefore >= 0)) {
    facts.push('allows_mate');
  }

  if (isSacrifice && (category === 'brilliant' || category === 'great' || category === 'best')) {
    facts.push('material_sacrifice');
  }

  if (move.flags.includes('k') || move.flags.includes('q')) {
    facts.push('castling');
  }
  if (move.promotion) {
    facts.push('promotion');
  }

  const isNegative =
    category === 'inaccuracy' ||
    category === 'mistake' ||
    category === 'miss' ||
    category === 'blunder';

  if (!isNegative && move.captured) {
    facts.push('wins_material');
  }

  if (
    !isNegative &&
    secondBestWin !== null &&
    secondBestWin !== undefined &&
    winBefore - secondBestWin >= 12
  ) {
    facts.push('only_move');
  }

  if (isNegative) {
    if (afterBestReplyUci && checkAllowsFork(move.fenAfter, afterBestReplyUci, move.color)) {
      facts.push('allows_fork');
    }
    if (checkHangsPiece(move, afterBestReplyUci)) {
      facts.push('hangs_piece');
    }
  }

  for (const fact of detectExtendedFacts(move, params, isNegative)) {
    if (!facts.includes(fact)) {
      facts.push(fact);
    }
  }

  return facts;
}

export interface LocalExplanationInput {
  san: string;
  category?: MoveCategory;
  bestMoveSan?: string | null;
  bestMoveUci?: string | null;
  winLoss: number;
  evalAfter: NormalizedScore;
  tacticalFacts?: TacticalFact[];
  phase?: GamePhase;
}

type SanPieceLetter = 'K' | 'Q' | 'R' | 'B' | 'N' | 'P';
type PromoPieceLetter = 'Q' | 'R' | 'B' | 'N';

const PT_PIECE_WITH_ARTICLE: Record<SanPieceLetter, string> = {
  K: 'o Rei',
  Q: 'a Dama',
  R: 'a Torre',
  B: 'o Bispo',
  N: 'o Cavalo',
  P: 'o Peão',
};

const PT_PROMO_PIECE: Record<PromoPieceLetter, string> = {
  Q: 'Dama',
  R: 'Torre',
  B: 'Bispo',
  N: 'Cavalo',
};

const EN_PIECE_NAME: Record<SanPieceLetter, string> = {
  K: 'King',
  Q: 'Queen',
  R: 'Rook',
  B: 'Bishop',
  N: 'Knight',
  P: 'Pawn',
};

function withInitialCase(phrase: string, capitalize: boolean): string {
  if (!capitalize || phrase.length === 0) {
    return phrase;
  }
  return phrase[0]!.toUpperCase() + phrase.slice(1);
}

/**
 * Formats a SAN or UCI move into a human-readable phrase naming the piece and squares.
 */
export function formatMoveDescription(
  moveText: string,
  locale: 'pt-BR' | 'en',
  capitalize: boolean = false,
): string {
  const trimmed = moveText.trim();
  if (!trimmed) {
    return trimmed;
  }
  const cleaned = trimmed.replace(/[+#!?]+$/g, '');

  if (cleaned === 'O-O-O' || cleaned === '0-0-0') {
    return withInitialCase(locale === 'pt-BR' ? 'fazer o roque grande' : 'castling queenside', capitalize);
  }
  if (cleaned === 'O-O' || cleaned === '0-0') {
    return withInitialCase(locale === 'pt-BR' ? 'fazer o roque curto' : 'castling kingside', capitalize);
  }

  const uciMatch = cleaned.match(/^([a-h][1-8])([a-h][1-8])([qrbn])?$/i);
  if (uciMatch) {
    const [, fromSq, toSq, promoRaw] = uciMatch;
    const promo = promoRaw ? (promoRaw.toUpperCase() as PromoPieceLetter) : undefined;
    if (locale === 'pt-BR') {
      const base = `mover de ${fromSq} para ${toSq}`;
      return withInitialCase(promo ? `${base} e promover para ${PT_PROMO_PIECE[promo]}` : base, capitalize);
    }
    const base = `moving from ${fromSq} to ${toSq}`;
    return withInitialCase(promo ? `${base} and promoting to a ${EN_PIECE_NAME[promo]}` : base, capitalize);
  }

  const sanMatch = cleaned.match(/^([KQRBN])?([a-h])?([1-8])?(x)?([a-h][1-8])(?:=([QRBN]))?$/);
  if (!sanMatch) {
    return trimmed;
  }

  const piece = (sanMatch[1] as SanPieceLetter | undefined) ?? undefined;
  const fromFile = sanMatch[2] ?? '';
  const fromRank = sanMatch[3] ?? '';
  const isCapture = Boolean(sanMatch[4]);
  const target = sanMatch[5]!;
  const promo = (sanMatch[6] as PromoPieceLetter | undefined) ?? undefined;
  const disambig = `${fromFile}${fromRank}`;

  if (locale === 'pt-BR') {
    const pieceKey: SanPieceLetter = piece ?? 'P';
    const actor = `${PT_PIECE_WITH_ARTICLE[pieceKey]}${disambig ? ` de ${disambig}` : ''}`;

    if (promo) {
      const phrase = isCapture
        ? `capturar em ${target} com ${actor} e promover para ${PT_PROMO_PIECE[promo]}`
        : `promover o Peão em ${target} para ${PT_PROMO_PIECE[promo]}`;
      return withInitialCase(phrase, capitalize);
    }
    if (isCapture) {
      return withInitialCase(`capturar em ${target} com ${actor}`, capitalize);
    }
    return withInitialCase(`mover ${actor} para ${target}`, capitalize);
  }

  const pieceKey: SanPieceLetter = piece ?? 'P';
  const enActor =
    !piece && disambig
      ? `the ${disambig}-Pawn`
      : `the ${EN_PIECE_NAME[pieceKey]}${disambig ? ` from ${disambig}` : ''}`;

  if (promo) {
    const phrase = isCapture
      ? `capturing on ${target} with ${enActor} and promoting to a ${EN_PIECE_NAME[promo]}`
      : `promoting the Pawn on ${target} to a ${EN_PIECE_NAME[promo]}`;
    return withInitialCase(phrase, capitalize);
  }
  if (isCapture) {
    return withInitialCase(`capturing on ${target} with ${enActor}`, capitalize);
  }
  return withInitialCase(`moving ${enActor} to ${target}`, capitalize);
}

/**
 * Generates an instant offline deterministic tactical explanation in `pt-BR` or `en` for any move.
 */
export function buildLocalExplanation(
  move: LocalExplanationInput,
  locale: 'pt-BR' | 'en',
  opening?: OpeningInfo | null,
): string {
  const category = move.category ?? 'good';
  const facts = new Set(move.tacticalFacts ?? []);
  const rawBest = move.bestMoveSan ?? move.bestMoveUci;
  const moveLabel = formatMoveDescription(move.san, locale, true);
  const bestLabel = rawBest ? formatMoveDescription(rawBest, locale, false) : null;
  const evalText = formatScore(move.evalAfter);

  if (locale === 'pt-BR') {
    if (category === 'book') {
      return opening
        ? `${moveLabel} faz parte da teoria de abertura (${opening.eco} — ${opening.name}).`
        : `${moveLabel} é um lance teórico conhecido de abertura.`;
    }
    if (facts.has('delivers_checkmate')) {
      return `${moveLabel} aplica xeque-mate e encerra a partida imediatamente.`;
    }
    if (category === 'brilliant') {
      return `${moveLabel} é um sacrifício brilhante que mantém forte iniciativa e compensação concreta (${evalText}).`;
    }
    if (category === 'great') {
      if (facts.has('only_move')) {
        return `${moveLabel} era praticamente o único lance preciso para sustentar a vantagem (${evalText}).`;
      }
      return `${moveLabel} aproveita com precisão a imprecisão do adversário (${evalText}).`;
    }
    if (category === 'best') {
      if (facts.has('finds_forced_mate')) {
        return `${moveLabel} é o melhor lance e força o xeque-mate (${evalText}).`;
      }
      if (facts.has('castling')) {
        return `${moveLabel} coloca o rei em segurança e conecta as torres — a melhor escolha (${evalText}).`;
      }
      if (facts.has('wins_material')) {
        return `${moveLabel} é o melhor lance, ganhando material limpo na posição (${evalText}).`;
      }
      return `${moveLabel} é a primeira escolha do Stockfish nesta posição (${evalText}).`;
    }
    if (category === 'excellent') {
      return `${moveLabel} é um lance excelente, mantendo praticamente toda a avaliação (${evalText}).`;
    }
    if (category === 'good') {
      return bestLabel
        ? `${moveLabel} é sólido e jogável, embora ${bestLabel} fosse ligeiramente mais preciso (${evalText}).`
        : `${moveLabel} é sólido e jogável, embora outra continuação fosse ligeiramente mais precisa (${evalText}).`;
    }

    const reasonParts: string[] = [];
    if (facts.has('allows_mate')) {
      reasonParts.push('permite sequência forçada de xeque-mate');
    } else if (facts.has('missed_mate')) {
      reasonParts.push('desperdiça um xeque-mate forçado');
    } else if (facts.has('allows_fork')) {
      reasonParts.push('permite um garfo tático do adversário');
    } else if (facts.has('hangs_piece')) {
      reasonParts.push('deixa material sem defesa suficiente');
    }

    const reasonText =
      reasonParts.length > 0
        ? reasonParts.join(' e ')
        : `perde ${move.winLoss.toFixed(1)}% de chance de vitória`;
    const suggestion = bestLabel ? ` O melhor era ${bestLabel}.` : '';

    if (category === 'miss') {
      return `${moveLabel} deixou passar uma chance clara (${reasonText}).${suggestion}`;
    }
    if (category === 'inaccuracy') {
      return `${moveLabel} é uma imprecisão que ${reasonText}.${suggestion}`;
    }
    if (category === 'mistake') {
      return `${moveLabel} é um erro relevante porque ${reasonText}.${suggestion}`;
    }
    return `${moveLabel} é um blunder grave pois ${reasonText} (${evalText}).${suggestion}`;
  }

  // English
  if (category === 'book') {
    return opening
      ? `${moveLabel} is a book opening move (${opening.eco} — ${opening.name}).`
      : `${moveLabel} follows standard opening theory.`;
  }
  if (facts.has('delivers_checkmate')) {
    return `${moveLabel} delivers checkmate and ends the game immediately.`;
  }
  if (category === 'brilliant') {
    return `${moveLabel} is a brilliant sacrifice that creates decisive initiative (${evalText}).`;
  }
  if (category === 'great') {
    if (facts.has('only_move')) {
      return `${moveLabel} was the only accurate move to keep the advantage (${evalText}).`;
    }
    return `${moveLabel} sharply punishes the opponent's slip (${evalText}).`;
  }
  if (category === 'best') {
    if (facts.has('finds_forced_mate')) {
      return `${moveLabel} is the top engine move, forcing checkmate (${evalText}).`;
    }
    if (facts.has('castling')) {
      return `${moveLabel} brings the king to safety and activates the rook — best move (${evalText}).`;
    }
    if (facts.has('wins_material')) {
      return `${moveLabel} is the strongest continuation, winning material cleanly (${evalText}).`;
    }
    return `${moveLabel} matches Stockfish's top choice in this position (${evalText}).`;
  }
  if (category === 'excellent') {
    return `${moveLabel} is an excellent move, preserving virtually full evaluation (${evalText}).`;
  }
  if (category === 'good') {
    return `${moveLabel} is playable and solid, though ${bestLabel ?? 'an alternative'} was slightly sharper (${evalText}).`;
  }

  const enReasons: string[] = [];
  if (facts.has('allows_mate')) {
    enReasons.push('allows a forced checkmate sequence');
  } else if (facts.has('missed_mate')) {
    enReasons.push('misses a forced checkmate');
  } else if (facts.has('allows_fork')) {
    enReasons.push('allows an opponent tactical fork');
  } else if (facts.has('hangs_piece')) {
    enReasons.push('leaves material insufficiently defended');
  }

  const enReason =
    enReasons.length > 0
      ? enReasons.join(' and ')
      : `drops ${move.winLoss.toFixed(1)}% winning chances`;
  const enSuggestion = bestLabel ? ` Best was ${bestLabel}.` : '';

  if (category === 'miss') {
    return `${moveLabel} missed a clear opportunity (${enReason}).${enSuggestion}`;
  }
  if (category === 'inaccuracy') {
    return `${moveLabel} is an inaccuracy that ${enReason}.${enSuggestion}`;
  }
  if (category === 'mistake') {
    return `${moveLabel} is a mistake because it ${enReason}.${enSuggestion}`;
  }
  return `${moveLabel} is a blunder as it ${enReason} (${evalText}).${enSuggestion}`;
}
