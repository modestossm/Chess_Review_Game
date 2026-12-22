import {
  formatScore,
  type CompactMoveDigest,
  type DecisiveMomentType,
  type GamePhase,
  type HolisticGameDigest,
} from '@chess/review-core';
import { Target, Zap } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import type { HolisticAiReport } from '../../services/aiCoach';
import { MoveCategoryBadge } from '../ReviewStatsCard';
import { AiFormattedText } from './AiFormattedText';

const DECISIVE_STYLE: Record<DecisiveMomentType, string> = {
  opening_deviation: 'border-amber-500/40 bg-amber-500/10 text-amber-700 dark:text-amber-300',
  turning_point: 'border-pink-500/45 bg-pink-500/10 text-pink-700 dark:text-pink-300',
  decisive_blunder: 'border-rose-500/45 bg-rose-500/10 text-rose-700 dark:text-rose-300',
  missed_win: 'border-orange-500/45 bg-orange-500/10 text-orange-700 dark:text-orange-300',
  brilliant_moment: 'border-teal-500/45 bg-teal-500/10 text-teal-700 dark:text-teal-300',
  endgame_collapse: 'border-red-600/45 bg-red-600/10 text-red-700 dark:text-red-300',
};

const PHASE_ACCENT: Record<GamePhase, string> = {
  opening: 'border-l-[#a88865]',
  middlegame: 'border-l-emerald-500',
  endgame: 'border-l-[#5c8bb0]',
};

export function AiPhasesTab({
  digest,
  report,
  onJumpToPly,
}: {
  digest: HolisticGameDigest;
  report: HolisticAiReport;
  onJumpToPly: (ply: number) => void;
}) {
  const { t } = useI18n();

  return (
    <div data-testid="ai-section-phases" className="space-y-2.5">
      {digest.phases.map((seg) => {
        const aiPhase = report.phases.find((p) => p.phase === seg.phase);
        return (
          <div
            key={`${seg.phase}-${seg.startPly}`}
            className={`rounded-xl border border-stone-200 dark:border-stone-800 border-l-[3px] ${PHASE_ACCENT[seg.phase]} bg-stone-50/70 dark:bg-stone-900/50 p-3 space-y-1.5`}
          >
            <div className="flex flex-wrap items-center justify-between gap-1.5">
              <button
                type="button"
                onClick={() => onJumpToPly(seg.startPly)}
                className="inline-flex items-center gap-1.5 font-bold hover:text-emerald-500 cursor-pointer"
              >
                <Target className="w-3.5 h-3.5 text-emerald-500" />
                <span>{t.review.phases[seg.phase]}</span>
                <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-stone-200/80 dark:bg-stone-800 text-stone-600 dark:text-stone-300">
                  {t.review.aiReport.sections.movesRange} {seg.moveRangeLabel}
                </span>
              </button>
              <span className="font-mono text-[11px] font-semibold">
                {seg.accuracyWhite ?? '—'}% / {seg.accuracyBlack ?? '—'}%
              </span>
            </div>

            <div className="flex flex-wrap gap-2 text-[10px] text-stone-500 dark:text-stone-400 font-mono">
              <span>
                {formatScore(seg.evalAtStart)} → {formatScore(seg.evalAtEnd)}
              </span>
              {(seg.blunderWhite > 0 || seg.blunderBlack > 0) && (
                <span className="text-rose-500">
                  ?? {seg.blunderWhite}/{seg.blunderBlack}
                </span>
              )}
              {(seg.mistakeWhite > 0 || seg.mistakeBlack > 0) && (
                <span className="text-amber-500">
                  ? {seg.mistakeWhite}/{seg.mistakeBlack}
                </span>
              )}
              {seg.phase === 'opening' && digest.openingDeviation && (
                <button
                  type="button"
                  onClick={() => onJumpToPly(digest.openingDeviation!.deviationPly)}
                  className="text-amber-600 dark:text-amber-400 underline cursor-pointer"
                >
                  {t.review.aiReport.previewDeviation}: {digest.openingDeviation.deviationMoveLabel}
                </button>
              )}
              {seg.phase === 'endgame' && digest.endgameType !== 'none' && (
                <span className="text-sky-600 dark:text-sky-400">
                  {t.review.aiReport.endgameTypes[digest.endgameType]}
                </span>
              )}
            </div>

            {aiPhase && (
              <div className="space-y-1 pt-0.5">
                {aiPhase.verdict && (
                  <p className="text-[11px] font-semibold text-stone-800 dark:text-stone-100">
                    {aiPhase.verdict}
                  </p>
                )}
                <AiFormattedText
                  text={aiPhase.narrative}
                  className="text-[11px] text-stone-700 dark:text-stone-300 leading-relaxed"
                />
                {aiPhase.keyLesson && (
                  <p className="text-[10.5px] italic text-stone-600 dark:text-stone-400">
                    {t.review.aiReport.sections.keyLesson}: {aiPhase.keyLesson}
                  </p>
                )}
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}

export function AiMomentsTab({
  report,
  activePly,
  moveByPly,
  onJumpToPly,
}: {
  report: HolisticAiReport;
  activePly: number;
  moveByPly: Map<number, CompactMoveDigest>;
  onJumpToPly: (ply: number) => void;
}) {
  const { t } = useI18n();

  return (
    <div data-testid="ai-section-decisive" className="space-y-2">
      {report.decisiveMoments.length === 0 ? (
        <p className="text-stone-500 dark:text-stone-400 py-4 text-center">
          {t.review.aiReport.noDecisiveHint}
        </p>
      ) : (
        report.decisiveMoments.map((dm) => {
          const moveInfo = moveByPly.get(dm.ply);
          const isSelected = activePly === dm.ply;
          return (
            <button
              key={`${dm.ply}-${dm.type}`}
              type="button"
              data-testid={`ai-decisive-ply-${dm.ply}`}
              onClick={() => onJumpToPly(dm.ply)}
              className={`w-full text-left rounded-xl border p-3 space-y-1.5 transition cursor-pointer ${
                isSelected
                  ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/40'
                  : 'border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 hover:bg-stone-100 dark:hover:bg-stone-800/70'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-1.5">
                <div className="flex items-center gap-1.5 min-w-0">
                  {moveInfo ? (
                    <MoveCategoryBadge compact category={moveInfo.category} showLabel={false} />
                  ) : (
                    <Zap className="w-3.5 h-3.5 text-amber-500" />
                  )}
                  <span className="font-mono font-bold text-xs">
                    {moveInfo?.label ?? `Ply ${dm.ply}`}
                  </span>
                  <span
                    className={`px-1.5 py-0.5 rounded border text-[10px] font-semibold ${DECISIVE_STYLE[dm.type]}`}
                  >
                    {t.review.aiReport.decisiveTypes[dm.type]}
                  </span>
                </div>
                {moveInfo && (
                  <span className="font-mono text-[10px] text-stone-500 dark:text-stone-400">
                    {moveInfo.evalBefore} → {moveInfo.evalAfter}
                  </span>
                )}
              </div>
              {dm.title && (
                <p className="font-semibold text-xs text-stone-800 dark:text-stone-100">
                  {dm.title}
                </p>
              )}
              <AiFormattedText
                text={dm.impact}
                className="text-[11px] text-stone-600 dark:text-stone-300 leading-relaxed"
              />
              {(dm.betterIdea || moveInfo?.bestMoveSan) && (
                <div className="text-[10.5px] text-emerald-700 dark:text-emerald-400">
                  <strong className="mr-1">{t.review.aiReport.sections.betterIdea}:</strong>
                  <AiFormattedText
                    text={dm.betterIdea ?? moveInfo?.bestMoveSan ?? ''}
                    className="inline"
                  />
                </div>
              )}
            </button>
          );
        })
      )}
    </div>
  );
}
