import type { HolisticGameDigest } from '@chess/review-core';
import { Bot, Sparkles } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import type { HolisticAiReport, HolisticCoverageMode } from '../../services/aiCoach';
import { AiFormattedText } from './AiFormattedText';

interface AiPreGenerateStateProps {
  digest: HolisticGameDigest;
  coverageMode: HolisticCoverageMode;
  readOnlyShared: boolean;
  aiConfigured: boolean;
  onCoverageModeChange: (mode: HolisticCoverageMode) => void;
  onGenerate: (mode: HolisticCoverageMode) => void;
  onOpenAiSettings: () => void;
}

export function AiPreGenerateState({
  digest,
  coverageMode,
  readOnlyShared,
  aiConfigured,
  onCoverageModeChange,
  onGenerate,
  onOpenAiSettings,
}: AiPreGenerateStateProps) {
  const { t } = useI18n();
  const formatCastlingSummary = (side: 'kingside' | 'queenside' | null) => {
    if (side === 'kingside') return t.review.aiReport.kingCastledShort;
    if (side === 'queenside') return t.review.aiReport.kingCastledLong;
    return t.review.aiReport.kingUncastled;
  };

  return (
    <div className="space-y-3">
      <p className="text-stone-600 dark:text-stone-300 leading-relaxed">
        {t.review.aiReport.subtitle}
      </p>

      <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-stone-900/60 p-3 space-y-2">
        <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
          {t.review.aiReport.previewTitle}
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-[11px]">
          <div className="rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-2.5 py-1.5">
            <span className="text-stone-500 dark:text-stone-400 block">
              {t.review.aiReport.previewOpening}
            </span>
            <span className="font-semibold">
              {digest.opening
                ? `${digest.opening.eco} · ${digest.opening.name}`
                : t.review.aiReport.previewNoOpening}
            </span>
          </div>
          <div className="rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-2.5 py-1.5">
            <span className="text-stone-500 dark:text-stone-400 block">
              {t.review.aiReport.previewEndgame}
            </span>
            <span className="font-semibold">
              {t.review.aiReport.endgameTypes[digest.endgameType]}
            </span>
          </div>
          <div className="rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-2.5 py-1.5">
            <span className="text-stone-500 dark:text-stone-400 block">
              {t.review.aiReport.previewDeviation}
            </span>
            <span className="font-semibold font-mono">
              {digest.openingDeviation?.deviationMoveLabel ?? '—'}
            </span>
          </div>
          <div className="rounded-lg bg-white dark:bg-stone-900 border border-stone-200 dark:border-stone-800 px-2.5 py-1.5">
            <span className="text-stone-500 dark:text-stone-400 block">
              {t.review.aiReport.previewDecisiveCount}
            </span>
            <span className="font-semibold font-mono">{digest.decisiveMoments.length}</span>
          </div>
        </div>
        <div className="flex flex-wrap gap-1.5 pt-0.5 text-[10px]">
          <span className="px-2 py-0.5 rounded-full bg-stone-200/80 dark:bg-stone-800">
            {t.review.filterWhite}: {formatCastlingSummary(digest.kingSafety.whiteCastledSide)}
          </span>
          <span className="px-2 py-0.5 rounded-full bg-stone-200/80 dark:bg-stone-800">
            {t.review.filterBlack}: {formatCastlingSummary(digest.kingSafety.blackCastledSide)}
          </span>
        </div>
      </div>

      {!readOnlyShared && (
        <div className="grid grid-cols-2 gap-1.5">
          {(['hybrid', 'full'] as const).map((mode) => (
            <button
              key={mode}
              type="button"
              data-testid={`ai-coverage-${mode}`}
              onClick={() => onCoverageModeChange(mode)}
              className={`rounded-lg border px-2 py-1.5 text-left transition cursor-pointer ${
                coverageMode === mode
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-800 dark:text-emerald-200'
                  : 'border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900/60 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              <span className="block text-[11px] font-bold">
                {mode === 'hybrid'
                  ? t.review.aiReport.coverageHybrid
                  : t.review.aiReport.coverageFull}
              </span>
              <span className="block text-[10px] leading-snug text-stone-500 dark:text-stone-400 mt-0.5">
                {mode === 'hybrid'
                  ? t.review.aiReport.coverageHybridHint
                  : t.review.aiReport.coverageFullHint}
              </span>
            </button>
          ))}
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {aiConfigured ? (
          <button
            type="button"
            data-testid="generate-holistic-ai-btn"
            onClick={() => onGenerate(coverageMode)}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs cursor-pointer"
          >
            <Sparkles className="w-4 h-4 shrink-0" />
            {t.review.aiReport.generateBtn}
          </button>
        ) : (
          <button
            type="button"
            data-testid="configure-ai-from-panel-btn"
            onClick={onOpenAiSettings}
            className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold shadow-xs cursor-pointer"
          >
            <Bot className="w-4 h-4 shrink-0" />
            {t.review.aiReport.configureAiBtn}
          </button>
        )}
      </div>
    </div>
  );
}

interface AiSummaryTabProps {
  digest: HolisticGameDigest;
  report: HolisticAiReport;
  reportMeta: { model: string; reviewDepth: number } | null;
}

export function AiSummaryTab({ digest, report, reportMeta }: AiSummaryTabProps) {
  const { t } = useI18n();

  return (
    <div data-testid="ai-section-summary" className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span
          data-testid="ai-generated-badge"
          className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-line-subtle bg-surface-subtle text-stone-700 dark:text-stone-300 text-[10px] font-semibold"
        >
          {t.review.aiReport.aiBadge}
        </span>
        {reportMeta && (
          <span className="text-[10px] font-mono text-stone-500 dark:text-stone-400">
            {t.review.aiReport.basedOnStockfish.replace('{depth}', String(reportMeta.reviewDepth))}{' '}
            · {reportMeta.model}
          </span>
        )}
      </div>

      <h3 data-testid="ai-report-headline" className="text-sm font-bold leading-snug text-stone-900 dark:text-stone-100">
        {report.headline}
      </h3>

      {report.characterTags.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {report.characterTags.map((tag) => (
            <span
              key={tag}
              className="px-2 py-0.5 rounded-full bg-surface-subtle border border-line-subtle text-stone-700 dark:text-stone-300 text-[10px] font-medium"
            >
              {tag}
            </span>
          ))}
        </div>
      )}

      <AiFormattedText
        text={report.executiveSummary}
        className="text-xs text-stone-700 dark:text-stone-200 leading-relaxed"
      />

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
        {[
          {
            colorLabel: digest.whiteName,
            acc: digest.accuracyWhite,
            elo: digest.estimatedRatingWhite,
            swatch: 'bg-stone-100 border-stone-400',
            data: report.whiteAssessment,
          },
          {
            colorLabel: digest.blackName,
            acc: digest.accuracyBlack,
            elo: digest.estimatedRatingBlack,
            swatch: 'bg-stone-800 border-stone-500',
            data: report.blackAssessment,
          },
        ].map((side) => (
          <div
            key={side.colorLabel}
            className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-900/60 p-3 space-y-1.5"
          >
            <div className="flex items-center justify-between gap-2">
              <span className="inline-flex items-center gap-1.5 font-bold min-w-0 truncate">
                <span className={`w-2.5 h-2.5 rounded-xs border shrink-0 ${side.swatch}`} />
                <span className="truncate">{side.colorLabel}</span>
              </span>
              <span className="font-mono font-bold text-[11px] shrink-0">
                {side.acc}%{side.elo ? ` · ~${side.elo}` : ''}
              </span>
            </div>
            <p className="text-[11px] text-stone-700 dark:text-stone-300 leading-snug">
              {side.data.summary}
            </p>
            {side.data.strength && (
              <p className="text-[10px] text-emerald-700 dark:text-emerald-400 leading-snug">
                <strong>{t.review.aiReport.sections.strength}:</strong> {side.data.strength}
              </p>
            )}
            {side.data.weakness && (
              <p className="text-[10px] text-rose-600 dark:text-rose-400 leading-snug">
                <strong>{t.review.aiReport.sections.weakness}:</strong> {side.data.weakness}
              </p>
            )}
          </div>
        ))}
      </div>
    </div>
  );
}
