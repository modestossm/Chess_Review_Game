import type { TacticalFact } from './explanations.js';
import type { EndgameType, HolisticGameDigest } from './holisticDigest.js';

export interface OpeningPlanReference {
  ecoPrefixes: readonly string[];
  familyNamePt: string;
  familyNameEn: string;
  whitePlanPt: string;
  whitePlanEn: string;
  blackPlanPt: string;
  blackPlanEn: string;
  keyBreaks: readonly string[];
  themesPt: readonly string[];
  themesEn: readonly string[];
}

export interface ChessTechniqueReference {
  id: string;
  category: 'tactical' | 'strategic' | 'endgame' | 'opening';
  namePt: string;
  nameEn: string;
  summaryPt: string;
  summaryEn: string;
  studyTipPt: string;
  studyTipEn: string;
  triggerFacts?: readonly TacticalFact[];
  triggerEndgames?: readonly EndgameType[];
}

export interface HistoricalGameReference {
  id: string;
  white: string;
  black: string;
  year: number;
  event: string;
  eco: string;
  openingName: string;
  result: '1-0' | '0-1' | '1/2-1/2';
  matchEcoPrefixes: readonly string[];
  matchEndgames?: readonly EndgameType[];
  matchFacts?: readonly TacticalFact[];
  matchOppositeCastling?: boolean;
  connectionPt: string;
  connectionEn: string;
  lessonPt: string;
  lessonEn: string;
}

export interface MatchedTechniqueReference {
  ref: ChessTechniqueReference;
  relatedPlies: number[];
}

export interface MatchedGameReferences {
  openingPlan: OpeningPlanReference | null;
  techniques: MatchedTechniqueReference[];
  historicalGames: HistoricalGameReference[];
}

import {
  HISTORICAL_GAMES_CATALOG,
  OPENING_PLAN_REFERENCES,
  TECHNIQUE_REFERENCES,
} from './data/references.data.js';
export { HISTORICAL_GAMES_CATALOG, OPENING_PLAN_REFERENCES, TECHNIQUE_REFERENCES };

function matchEcoPrefix(eco: string, prefixes: readonly string[]): boolean {
  return prefixes.some((prefix) => eco.toUpperCase().startsWith(prefix.toUpperCase()));
}

/**
 * Matches curated, verified opening plans, tactical/endgame techniques, and historical classics
 * deterministically against a game's holistic digest.
 */
export function matchGameReferences(digest: HolisticGameDigest): MatchedGameReferences {
  const eco = digest.opening?.eco ?? '';
  const openingPlan = eco
    ? (OPENING_PLAN_REFERENCES.find((plan) => matchEcoPrefix(eco, plan.ecoPrefixes)) ?? null)
    : null;

  // Score techniques by actual occurrence count and relevance to the endgame
  const scoredTechniques: Array<{ ref: ChessTechniqueReference; score: number; plies: number[] }> = [];
  for (const tech of TECHNIQUE_REFERENCES) {
    let score = 0;
    const pliesSet = new Set<number>();

    if (tech.triggerFacts) {
      for (const fact of tech.triggerFacts) {
        const count = digest.tacticalMotifCounts[fact] ?? 0;
        if (count > 0) {
          score += Math.min(4, count) * 2;
          for (const p of digest.tacticalMotifPlies[fact] ?? []) {
            pliesSet.add(p);
          }
        }
      }
    }

    if (tech.triggerEndgames && tech.triggerEndgames.includes(digest.endgameType)) {
      score += 5;
      if (digest.endgameStartPly) {
        pliesSet.add(digest.endgameStartPly);
      }
    }

    if (
      tech.id === 'king_safety' &&
      (digest.kingSafety.whiteKingStuckInCenter || digest.kingSafety.blackKingStuckInCenter)
    ) {
      score += 3;
    }

    if (score > 0) {
      scoredTechniques.push({
        ref: tech,
        score,
        plies: [...pliesSet].sort((a, b) => a - b).slice(0, 5),
      });
    }
  }

  scoredTechniques.sort((a, b) => b.score - a.score);
  const techniques = scoredTechniques.slice(0, 6).map(({ ref, plies }) => ({
    ref,
    relatedPlies: plies,
  }));

  // Score historical classics by ECO match, endgame match, and shared tactical motifs
  const scoredHistory = HISTORICAL_GAMES_CATALOG.map((game) => {
    let score = 0;
    if (eco && game.eco.toUpperCase() === eco.toUpperCase()) {
      score += 10;
    } else if (eco && matchEcoPrefix(eco, game.matchEcoPrefixes)) {
      score += 5;
    }
    if (game.matchEndgames && game.matchEndgames.includes(digest.endgameType)) {
      score += 4;
    }
    if (game.matchOppositeCastling && digest.kingSafety.oppositeSideCastling) {
      score += 4;
    }
    if (game.matchFacts) {
      for (const fact of game.matchFacts) {
        if ((digest.tacticalMotifCounts[fact] ?? 0) > 0) {
          score += 2;
        }
      }
    }
    return { game, score };
  })
    .filter((entry) => entry.score > 0)
    .sort((a, b) => b.score - a.score);

  const historicalGames =
    scoredHistory.length > 0
      ? scoredHistory.slice(0, 3).map((e) => e.game)
      : HISTORICAL_GAMES_CATALOG.slice(0, 2);

  return {
    openingPlan,
    techniques,
    historicalGames,
  };
}

/**
 * Formats curated matched references into a concise block for LLM grounding.
 */
export function formatReferencesForPrompt(
  refs: MatchedGameReferences,
  locale: 'pt-BR' | 'en',
): string {
  const lines: string[] = ['CURATED_VERIFIED_REFERENCES:'];

  if (refs.openingPlan) {
    lines.push(
      `OPENING_PLAN: ${locale === 'pt-BR' ? refs.openingPlan.familyNamePt : refs.openingPlan.familyNameEn} | W: ${locale === 'pt-BR' ? refs.openingPlan.whitePlanPt : refs.openingPlan.whitePlanEn} | B: ${locale === 'pt-BR' ? refs.openingPlan.blackPlanPt : refs.openingPlan.blackPlanEn} | Breaks: ${refs.openingPlan.keyBreaks.join(', ')}`,
    );
  }

  if (refs.techniques.length > 0) {
    lines.push('VERIFIED_TECHNIQUES:');
    for (const item of refs.techniques) {
      const name = locale === 'pt-BR' ? item.ref.namePt : item.ref.nameEn;
      const summary = locale === 'pt-BR' ? item.ref.summaryPt : item.ref.summaryEn;
      lines.push(`- id=${item.ref.id} | ${name} | plies=[${item.relatedPlies.join(',')}] | ${summary}`);
    }
  }

  if (refs.historicalGames.length > 0) {
    lines.push('VERIFIED_HISTORICAL_GAMES:');
    for (const g of refs.historicalGames) {
      const lesson = locale === 'pt-BR' ? g.lessonPt : g.lessonEn;
      lines.push(
        `- id=${g.id} | ${g.white} vs ${g.black} (${g.year}, ${g.event}, ${g.eco} ${g.openingName}, ${g.result}) | ${lesson}`,
      );
    }
  }

  return lines.join('\n');
}
