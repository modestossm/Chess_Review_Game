import { Chess } from 'chess.js';
import {
  applySanOrPtMove,
  formatMoveLabel,
  INITIAL_FEN,
  type Color,
  type Square,
} from '@chess/chess-core';
import { RAW_STUDY_PRESETS } from './data/studyPresets.data.js';

export type StudyPerspective = 'w' | 'b' | 'both';
export type StudyLength = 'essential' | 'deep';
export type StudyCategory = 'opening' | 'endgame' | 'tactics';

export interface ValidatedStudyBranch {
  id: string;
  label: string;
  comment: string;
  steps: ValidatedStudyStep[];
}

export interface ValidatedStudyStep {
  plyOffset: number;
  moveNumber: number;
  color: Color;
  san: string;
  uci: string;
  from: Square;
  to: Square;
  fenBefore: string;
  fenAfter: string;
  comment: string;
  whiteIdea?: string;
  blackIdea?: string;
  threat?: string;
  alternatives: ValidatedStudyBranch[];
}

export interface StudyCommonMistake {
  san: string;
  moveLabel?: string;
  whyBad: string;
  betterSan?: string;
  fenBefore?: string;
}

export interface StudyLesson {
  id: string;
  source: 'curated' | 'ai';
  title: string;
  topic: string;
  category?: StudyCategory;
  eco?: string;
  perspective: StudyPerspective;
  startingFen: string;
  overview: string;
  whitePlans: string[];
  blackPlans: string[];
  commonMistakes: StudyCommonMistake[];
  mainLine: ValidatedStudyStep[];
  suggestedQuestions: string[];
  truncatedInvalidCount?: number;
}

export interface RawStudyAlternativeInput {
  label?: string;
  comment?: string;
  san: string;
  continuationSan?: string[];
}

export interface RawStudyStepInput {
  san: string;
  comment?: string;
  whiteIdea?: string;
  blackIdea?: string;
  threat?: string;
  alternatives?: RawStudyAlternativeInput[];
}

export interface RawStudyLessonInput {
  id?: string;
  source?: 'curated' | 'ai';
  title?: string;
  topic?: string;
  category?: StudyCategory;
  eco?: string;
  perspective?: StudyPerspective;
  startingFen?: string;
  overview?: string;
  whitePlans?: string[];
  blackPlans?: string[];
  commonMistakes?: StudyCommonMistake[];
  mainLine?: RawStudyStepInput[];
  suggestedQuestions?: string[];
}

function tryApplySanOrPt(fen: string, rawSan: string, ply: number) {
  return applySanOrPtMove(fen, rawSan, ply);
}

function getSafeStartingFen(candidateFen: string | undefined, fallbackFen: string): string {
  if (candidateFen && candidateFen.trim()) {
    try {
      const check = new Chess(candidateFen.trim());
      return check.fen();
    } catch {
      // Fallback below
    }
  }
  try {
    return new Chess(fallbackFen).fen();
  } catch {
    return INITIAL_FEN;
  }
}

function asStringArray(value: unknown, maxItems = 5): string[] {
  if (!Array.isArray(value)) return [];
  return value
    .filter((item): item is string => typeof item === 'string' && item.trim().length > 0)
    .map((item) => item.trim())
    .slice(0, maxItems);
}

/**
 * Validates every move and variation in a raw study lesson sequentially via `chess.js`.
 * Guarantees zero illegal moves reach the interactive study board; truncates cleanly on error.
 */
export function validateStudyLesson(
  raw: RawStudyLessonInput,
  fallbackFen: string = INITIAL_FEN,
): StudyLesson {
  const startingFen = getSafeStartingFen(raw.startingFen, fallbackFen);
  const startChess = new Chess(startingFen);
  const basePly = Math.max(0, (startChess.moveNumber() - 1) * 2 + (startChess.turn() === 'b' ? 1 : 0));

  let fen = startingFen;
  let truncatedInvalidCount = 0;
  const mainLine: ValidatedStudyStep[] = [];
  const rawMain = Array.isArray(raw.mainLine) ? raw.mainLine : [];

  for (let i = 0; i < rawMain.length; i += 1) {
    const stepInput = rawMain[i]!;
    if (!stepInput || typeof stepInput.san !== 'string') {
      truncatedInvalidCount += 1;
      break;
    }

    const applied = tryApplySanOrPt(fen, stepInput.san, basePly + i + 1);
    if (!applied) {
      truncatedInvalidCount += rawMain.length - i;
      break;
    }

    const alternatives: ValidatedStudyBranch[] = [];
    const rawAlts = Array.isArray(stepInput.alternatives) ? stepInput.alternatives : [];
    for (let aIdx = 0; aIdx < rawAlts.length; aIdx += 1) {
      const alt = rawAlts[aIdx];
      if (!alt || typeof alt.san !== 'string') continue;

      const altFirst = tryApplySanOrPt(fen, alt.san, basePly + i + 1);
      if (!altFirst) {
        truncatedInvalidCount += 1;
        continue;
      }

      const branchSteps: ValidatedStudyStep[] = [
        {
          plyOffset: i + 1,
          moveNumber: altFirst.move.moveNumber,
          color: altFirst.move.color,
          san: altFirst.move.san,
          uci: altFirst.move.uci,
          from: altFirst.move.from,
          to: altFirst.move.to,
          fenBefore: altFirst.move.fenBefore,
          fenAfter: altFirst.move.fenAfter,
          comment: typeof alt.comment === 'string' ? alt.comment.trim() : '',
          alternatives: [],
        },
      ];

      let altFen = altFirst.fenAfter;
      const cont = Array.isArray(alt.continuationSan) ? alt.continuationSan : [];
      for (let cIdx = 0; cIdx < cont.length; cIdx += 1) {
        const contSan = cont[cIdx];
        if (typeof contSan !== 'string') break;
        const contApplied = tryApplySanOrPt(altFen, contSan, basePly + i + 2 + cIdx);
        if (!contApplied) {
          truncatedInvalidCount += 1;
          break;
        }
        branchSteps.push({
          plyOffset: i + 2 + cIdx,
          moveNumber: contApplied.move.moveNumber,
          color: contApplied.move.color,
          san: contApplied.move.san,
          uci: contApplied.move.uci,
          from: contApplied.move.from,
          to: contApplied.move.to,
          fenBefore: contApplied.move.fenBefore,
          fenAfter: contApplied.move.fenAfter,
          comment: '',
          alternatives: [],
        });
        altFen = contApplied.fenAfter;
      }

      alternatives.push({
        id: `alt-${i + 1}-${aIdx + 1}`,
        label:
          typeof alt.label === 'string' && alt.label.trim().length > 0
            ? alt.label.trim()
            : formatMoveLabel(altFirst.move.moveNumber, altFirst.move.color, altFirst.move.san),
        comment: typeof alt.comment === 'string' ? alt.comment.trim() : '',
        steps: branchSteps,
      });
    }

    mainLine.push({
      plyOffset: i + 1,
      moveNumber: applied.move.moveNumber,
      color: applied.move.color,
      san: applied.move.san,
      uci: applied.move.uci,
      from: applied.move.from,
      to: applied.move.to,
      fenBefore: applied.move.fenBefore,
      fenAfter: applied.move.fenAfter,
      comment: typeof stepInput.comment === 'string' ? stepInput.comment.trim() : '',
      whiteIdea:
        typeof stepInput.whiteIdea === 'string' && stepInput.whiteIdea.trim()
          ? stepInput.whiteIdea.trim()
          : undefined,
      blackIdea:
        typeof stepInput.blackIdea === 'string' && stepInput.blackIdea.trim()
          ? stepInput.blackIdea.trim()
          : undefined,
      threat:
        typeof stepInput.threat === 'string' && stepInput.threat.trim()
          ? stepInput.threat.trim()
          : undefined,
      alternatives,
    });

    fen = applied.fenAfter;
  }

  const commonMistakes: StudyCommonMistake[] = [];
  if (Array.isArray(raw.commonMistakes)) {
    for (const m of raw.commonMistakes.slice(0, 6)) {
      if (!m || typeof m.san !== 'string' || typeof m.whyBad !== 'string') continue;
      let validatedFenBefore: string | undefined;
      if (m.fenBefore) {
        try {
          validatedFenBefore = new Chess(m.fenBefore).fen();
        } catch {
          validatedFenBefore = undefined;
        }
      }
      commonMistakes.push({
        san: m.san.trim(),
        moveLabel: m.moveLabel?.trim() || undefined,
        whyBad: m.whyBad.trim(),
        betterSan: m.betterSan?.trim() || undefined,
        fenBefore: validatedFenBefore,
      });
    }
  }

  return {
    id:
      typeof raw.id === 'string' && raw.id.trim().length > 0
        ? raw.id.trim()
        : `study-${Date.now()}`,
    source: raw.source === 'curated' ? 'curated' : 'ai',
    title:
      typeof raw.title === 'string' && raw.title.trim().length > 0
        ? raw.title.trim()
        : typeof raw.topic === 'string' && raw.topic.trim().length > 0
          ? raw.topic.trim()
          : 'Study Lesson',
    topic:
      typeof raw.topic === 'string' && raw.topic.trim().length > 0
        ? raw.topic.trim()
        : typeof raw.title === 'string'
          ? raw.title.trim()
          : 'Chess Study',
    category: raw.category,
    eco: typeof raw.eco === 'string' && raw.eco.trim() ? raw.eco.trim() : undefined,
    perspective:
      raw.perspective === 'w' || raw.perspective === 'b' || raw.perspective === 'both'
        ? raw.perspective
        : 'both',
    startingFen,
    overview: typeof raw.overview === 'string' ? raw.overview.trim() : '',
    whitePlans: asStringArray(raw.whitePlans, 5),
    blackPlans: asStringArray(raw.blackPlans, 5),
    commonMistakes,
    mainLine,
    suggestedQuestions: asStringArray(raw.suggestedQuestions, 5),
    truncatedInvalidCount,
  };
}

export interface StudyPresetEntry {
  id: string;
  category: StudyCategory;
  eco?: string;
  defaultPerspective: StudyPerspective;
  ptBR: RawStudyLessonInput;
  en: RawStudyLessonInput;
}

const studyPresetsCache = new Map<'pt-BR' | 'en', readonly StudyLesson[]>();

/**
 * Returns all curated, chess.js-validated study presets localized for `pt-BR` or `en` (memoized).
 */
export function getStudyPresets(locale: 'pt-BR' | 'en'): StudyLesson[] {
  let cached = studyPresetsCache.get(locale);
  if (!cached) {
    cached = RAW_STUDY_PRESETS.map((entry) =>
      validateStudyLesson(locale === 'pt-BR' ? entry.ptBR : entry.en),
    );
    studyPresetsCache.set(locale, cached);
  }
  return [...cached];
}

/**
 * Finds and returns a single validated curated preset by ID.
 */
export function getStudyPresetById(id: string, locale: 'pt-BR' | 'en'): StudyLesson | null {
  return getStudyPresets(locale).find((preset) => preset.id === id) ?? null;
}
