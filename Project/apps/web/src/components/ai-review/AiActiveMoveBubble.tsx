import { useEffect, useState } from 'react';
import type { CompactMoveDigest, HolisticGameDigest, ReviewedMove } from '@chess/review-core';
import { ChevronDown, ChevronUp, GraduationCap, ListOrdered } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import { describeSanMove } from '../../services/aiCoach';
import { MoveCategoryBadge } from '../ReviewStatsCard';
import type { StudyLabLaunchRequest } from '../StudyBoardModal';
import { AiFormattedText } from './AiFormattedText';

interface AiActiveMoveBubbleProps {
  activePly: number;
  activeMoveDigest: CompactMoveDigest | null;
  activeMoveReviewed: ReviewedMove | null;
  activeMoveAiNote: { contextNote: string; connectionToGame?: string } | null;
  activeMoveLocalText: string;
  digest: HolisticGameDigest;
  headline?: string;
  showSeeTimeline: boolean;
  readOnlyShared: boolean;
  aiConfigured: boolean;
  explainingPly: number | null;
  gameContextSummary: string;
  onSeeTimeline: () => void;
  onExplainRoutineMove: (move: CompactMoveDigest) => Promise<void>;
  onOpenStudyLab: (req: StudyLabLaunchRequest) => void;
}

export function AiActiveMoveBubble({
  activePly,
  activeMoveDigest,
  activeMoveReviewed,
  activeMoveAiNote,
  activeMoveLocalText,
  digest,
  headline,
  showSeeTimeline,
  readOnlyShared,
  aiConfigured,
  explainingPly,
  gameContextSummary,
  onSeeTimeline,
  onExplainRoutineMove,
  onOpenStudyLab,
}: AiActiveMoveBubbleProps) {
  const { t, locale } = useI18n();
  const [bubbleExpanded, setBubbleExpanded] = useState(false);

  useEffect(() => {
    setBubbleExpanded(false);
  }, [activePly]);

  return (
    <div
      data-testid="active-move-bubble"
      className="shrink-0 mx-2.5 mt-2 rounded-lg border border-line-strong border-l-[3px] border-l-emerald-600 dark:border-l-emerald-500 bg-surface-subtle px-2.5 py-2 space-y-1"
    >
      {activeMoveDigest ? (
        <>
          <div className="flex items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 min-w-0">
              <MoveCategoryBadge compact category={activeMoveDigest.category} showLabel={false} />
              <span className="font-semibold text-xs text-stone-900 dark:text-stone-100 truncate">
                {describeSanMove(activeMoveDigest.label, locale)}
              </span>
              <span className="font-mono text-[10.5px] px-1.5 py-0.2 rounded bg-surface-card border border-line-subtle text-stone-600 dark:text-stone-300 shrink-0">
                {activeMoveDigest.label}
              </span>
              <span className="hidden sm:inline font-mono text-[10px] text-stone-500 dark:text-stone-400 shrink-0">
                {activeMoveDigest.evalBefore}→{activeMoveDigest.evalAfter}
              </span>
            </div>
            <span className="px-1.5 py-0.5 rounded-md border border-line-subtle bg-surface-card text-[10px] font-semibold text-stone-600 dark:text-stone-300 shrink-0">
              {activeMoveAiNote ? 'IA' : 'Stockfish'} · {t.review.phases[activeMoveDigest.phase]}
            </span>
          </div>

          <div className={bubbleExpanded ? 'max-h-[140px] overflow-y-auto space-y-1' : 'space-y-0.5'}>
            <div
              data-testid="active-move-bubble-text"
              className={bubbleExpanded ? '' : 'line-clamp-2'}
            >
              <AiFormattedText
                text={activeMoveAiNote?.contextNote ?? activeMoveLocalText}
                className="text-[11px] text-stone-800 dark:text-stone-100 leading-snug"
              />
            </div>
            {bubbleExpanded && activeMoveAiNote?.connectionToGame && (
              <AiFormattedText
                text={`↳ ${activeMoveAiNote.connectionToGame}`}
                className="text-[10.5px] text-stone-600 dark:text-stone-300 leading-snug"
              />
            )}
          </div>

          <div className="flex flex-wrap items-center justify-between gap-1.5 pt-0.5 text-[10px]">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => setBubbleExpanded((v) => !v)}
                className="inline-flex items-center gap-0.5 font-semibold text-emerald-600 dark:text-emerald-300 hover:underline cursor-pointer"
              >
                {bubbleExpanded ? (
                  <>
                    <ChevronUp className="w-3 h-3" />
                    {t.review.activeMoveBubble.collapse}
                  </>
                ) : (
                  <>
                    <ChevronDown className="w-3 h-3" />
                    {t.review.activeMoveBubble.expand}
                  </>
                )}
              </button>
              {showSeeTimeline && (
                <button
                  type="button"
                  onClick={onSeeTimeline}
                  className="inline-flex items-center gap-1 text-stone-600 dark:text-stone-300 hover:text-emerald-500 cursor-pointer"
                >
                  <ListOrdered className="w-3 h-3" />
                  {t.review.activeMoveBubble.seeTimeline}
                </button>
              )}
            </div>

            <div className="flex items-center gap-1.5">
              {!activeMoveAiNote && !readOnlyShared && aiConfigured && (
                <button
                  type="button"
                  disabled={explainingPly === activeMoveDigest.ply}
                  onClick={() => void onExplainRoutineMove(activeMoveDigest)}
                  className="px-1.5 py-0.5 rounded border border-emerald-500/40 bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 font-semibold hover:bg-emerald-500/20 disabled:opacity-50 cursor-pointer"
                >
                  {explainingPly === activeMoveDigest.ply
                    ? t.review.aiReport.explainingMove
                    : t.review.aiReport.explainMoveContextBtn}
                </button>
              )}
              {activeMoveReviewed && (
                <button
                  type="button"
                  onClick={() =>
                    onOpenStudyLab({
                      topic: `${activeMoveDigest.label} — ${digest.opening?.name ?? t.review.activeMoveBubble.studyPositionLabel}`,
                      startingFen: activeMoveReviewed.fenBefore,
                      perspective: activeMoveDigest.color,
                      gameContextSummary,
                    })
                  }
                  className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 hover:border-emerald-500/50 font-semibold cursor-pointer"
                >
                  <GraduationCap className="w-3 h-3 text-emerald-500" />
                  {t.review.activeMoveBubble.studyHere}
                </button>
              )}
            </div>
          </div>
        </>
      ) : (
        <div className="flex items-center justify-between gap-2 text-[11px]">
          <p className="text-stone-700 dark:text-stone-200 truncate">
            <strong className="mr-1">{t.review.startPos}:</strong>
            {digest.opening
              ? `${digest.opening.eco} ${digest.opening.name}`
              : (headline ?? t.review.activeMoveBubble.startHint)}
          </p>
          <span className="text-[10px] font-mono text-emerald-600 dark:text-emerald-300 shrink-0">
            {t.review.activeMoveBubble.arrowHint}
          </span>
        </div>
      )}
    </div>
  );
}
