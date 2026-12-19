import { applyMove, applySanOrPtMove, parseUciMove } from '@chess/chess-core';
import type { CandidateMoveMatch } from './types';

function cleanQuestionToken(token: string): string {
  return token.replace(/^[("'«]+|[)"'».,!?;:]+$/g, '');
}

/**
 * Extracts a legal candidate move mentioned in a user's question (supporting EN & PT-BR piece letters).
 */
export function extractCandidateMoveFromQuestion(
  fen: string,
  question: string,
): CandidateMoveMatch | null {
  const tokens = question.trim().split(/\s+/);
  for (const rawToken of tokens) {
    const cleaned = cleanQuestionToken(rawToken);
    if (!cleaned || cleaned.length < 2) {
      continue;
    }

    const uci = parseUciMove(cleaned);
    if (uci) {
      const appliedUci = applyMove(fen, uci);
      if (appliedUci) {
        return {
          san: appliedUci.move.san,
          uci: appliedUci.move.uci,
          fenAfter: appliedUci.fenAfter,
        };
      }
    }

    const applied = applySanOrPtMove(fen, cleaned);
    if (applied) {
      return {
        san: applied.move.san,
        uci: applied.move.uci,
        fenAfter: applied.fenAfter,
      };
    }
  }
  return null;
}
