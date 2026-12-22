import type {
  CompactMoveDigest,
  HolisticGameDigest,
  MatchedGameReferences,
  StudyLesson,
} from '@chess/review-core';
import { BookOpen, GraduationCap, History, ShieldCheck } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import type { HolisticAiReport } from '../../services/aiCoach';
import type { StudyLabLaunchRequest } from '../StudyBoardModal';
import { AiFormattedText } from './AiFormattedText';

interface AiReferencesTabProps {
  digest: HolisticGameDigest;
  matchedRefs: MatchedGameReferences;
  report: HolisticAiReport;
  studyPresets: StudyLesson[];
  moveByPly: Map<number, CompactMoveDigest>;
  aiConfigured: boolean;
  gameContextSummary: string;
  onJumpToPly: (ply: number) => void;
  onOpenStudyLab: (req: StudyLabLaunchRequest) => void;
}

export function AiReferencesTab({
  digest,
  matchedRefs,
  report,
  studyPresets,
  moveByPly,
  aiConfigured,
  gameContextSummary,
  onJumpToPly,
  onOpenStudyLab,
}: AiReferencesTabProps) {
  const { t, locale } = useI18n();

  return (
    <div data-testid="ai-section-references" className="space-y-3">
      {(matchedRefs.openingPlan || report.references.openingNote) && (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/70 dark:bg-stone-900/50 p-3 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="font-bold text-xs flex items-center gap-1.5">
              <BookOpen className="w-3.5 h-3.5 text-emerald-500" />
              {digest.opening
                ? `${digest.opening.eco} · ${digest.opening.name}`
                : locale === 'pt-BR'
                  ? matchedRefs.openingPlan?.familyNamePt
                  : matchedRefs.openingPlan?.familyNameEn}
            </span>
            <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-line-subtle bg-surface-card text-stone-600 dark:text-stone-300 text-[10px] font-medium">
              <ShieldCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
              {t.review.aiReport.curatedBadge}
            </span>
          </div>
          {report.references.openingNote && (
            <AiFormattedText
              text={report.references.openingNote}
              className="text-[11px] text-stone-700 dark:text-stone-200 leading-relaxed"
            />
          )}
          {matchedRefs.openingPlan && (
            <div className="space-y-0.5 text-[10px] text-stone-600 dark:text-stone-400">
              <p>
                <strong>{t.review.aiReport.sections.whitePlan}:</strong>{' '}
                {locale === 'pt-BR'
                  ? matchedRefs.openingPlan.whitePlanPt
                  : matchedRefs.openingPlan.whitePlanEn}
              </p>
              <p>
                <strong>{t.review.aiReport.sections.blackPlan}:</strong>{' '}
                {locale === 'pt-BR'
                  ? matchedRefs.openingPlan.blackPlanPt
                  : matchedRefs.openingPlan.blackPlanEn}
              </p>
              <p>
                <strong>{t.review.aiReport.sections.keyBreaks}:</strong>{' '}
                <span className="font-mono">{matchedRefs.openingPlan.keyBreaks.join(', ')}</span>
              </p>
            </div>
          )}
          <button
            type="button"
            onClick={() => {
              const eco = digest.opening?.eco ?? '';
              const matchingPreset = studyPresets.find(
                (p) => p.eco && eco && p.eco.slice(0, 2) === eco.slice(0, 2),
              );
              onOpenStudyLab({
                topic: digest.opening?.name ?? t.review.phases.opening,
                presetId: matchingPreset?.id,
                perspective: digest.humanColor ?? 'both',
                gameContextSummary,
                autoGenerate: !matchingPreset && aiConfigured,
              });
            }}
            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer mt-1"
          >
            <GraduationCap className="w-3.5 h-3.5" />
            {t.review.studyLab.studyOpeningBtn}
          </button>
        </div>
      )}

      {report.references.techniques.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            {t.review.aiReport.sections.techniques}
          </p>
          {report.references.techniques.map((tech, idx) => (
            <div
              key={`${tech.id ?? tech.name}-${idx}`}
              className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/40 p-2.5 space-y-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="font-bold text-[11px]">{tech.name}</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-line-subtle bg-surface-card text-stone-600 dark:text-stone-300 text-[10px] font-medium">
                  {tech.source === 'curated' && (
                    <ShieldCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  )}
                  {tech.source === 'curated'
                    ? t.review.aiReport.curatedBadge
                    : t.review.aiReport.aiSuggestionBadge}
                </span>
              </div>
              <AiFormattedText
                text={tech.explanation}
                className="text-[11px] text-stone-600 dark:text-stone-300 leading-snug"
              />
              {tech.relatedPlies.length > 0 && (
                <div className="flex flex-wrap gap-1 pt-0.5">
                  {tech.relatedPlies.map((ply) => (
                    <button
                      key={ply}
                      type="button"
                      onClick={() => onJumpToPly(ply)}
                      className="px-1.5 py-0.5 rounded bg-stone-200/80 dark:bg-stone-800 hover:bg-emerald-500/20 font-mono text-[10px] cursor-pointer"
                    >
                      {moveByPly.get(ply)?.label ?? `p${ply}`}
                    </button>
                  ))}
                </div>
              )}
            </div>
          ))}
        </div>
      )}

      {report.references.historicalGames.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 flex items-center gap-1">
            <History className="w-3 h-3" />
            {t.review.aiReport.sections.historicalGames}
          </p>
          {report.references.historicalGames.map((game, idx) => (
            <div
              key={`${game.id ?? game.title}-${idx}`}
              className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/40 p-2.5 space-y-1"
            >
              <div className="flex flex-wrap items-center justify-between gap-1">
                <span className="font-bold text-[11px]">{game.title}</span>
                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-line-subtle bg-surface-card text-stone-600 dark:text-stone-300 text-[10px] font-medium">
                  {game.source === 'curated' && (
                    <ShieldCheck className="w-3 h-3 text-emerald-600 dark:text-emerald-400" />
                  )}
                  {game.source === 'curated'
                    ? t.review.aiReport.curatedBadge
                    : t.review.aiReport.aiSuggestionBadge}
                </span>
              </div>
              {game.meta && (
                <p className="text-[10px] font-mono text-stone-500 dark:text-stone-400">
                  {game.meta}
                </p>
              )}
              <AiFormattedText
                text={game.connection}
                className="text-[11px] text-stone-700 dark:text-stone-300 leading-snug"
              />
              {game.takeaway && (
                <p className="text-[10px] italic text-stone-600 dark:text-stone-400">
                  {t.review.aiReport.sections.takeaway}: {game.takeaway}
                </p>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
