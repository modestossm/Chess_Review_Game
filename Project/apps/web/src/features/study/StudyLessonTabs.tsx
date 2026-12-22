import { useState } from 'react';
import type { Square } from '@chess/chess-core';
import type {
  StudyLesson,
  ValidatedStudyBranch,
  ValidatedStudyStep,
} from '@chess/review-core';
import {
  AlertTriangle,
  ArrowRight,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  GitBranch,
  RotateCcw,
} from 'lucide-react';
import { AiFormattedText } from '../../components/ai-review/AiFormattedText';
import { useI18n } from '../../i18n/I18nContext';
import { describeSanMove, extractMovePrefix } from '../../services/aiCoach';

export interface StudyQaEntry {
  id: string;
  question: string;
  fen: string;
  moveLabel?: string;
  answer: string;
  model: string;
}

export interface StudyFreeMove {
  san: string;
  from: Square;
  to: Square;
  fenAfter: string;
}

interface StudyLessonTabProps {
  lesson: StudyLesson;
  activeBranch: ValidatedStudyBranch | null;
  availableBranches: Array<{ branch: ValidatedStudyBranch; atStepIdx: number }>;
  activeSteps: ValidatedStudyStep[];
  stepIndex: number;
  currentStep: ValidatedStudyStep | null;
  nextLessonStep: ValidatedStudyStep | null;
  freeHistory: StudyFreeMove[];
  onSelectMainLine: () => void;
  onSelectBranch: (branch: ValidatedStudyBranch) => void;
  onSelectStepIndex: (idx: number) => void;
}

interface StudyStepNavBarProps {
  stepIndex: number;
  totalSteps: number;
  freeHistoryLength: number;
  nextLessonStep: ValidatedStudyStep | null;
  onPrevStep: () => void;
  onNextStep: () => void;
  onRestart: () => void;
}

export function StudyStepNavBar({
  stepIndex,
  totalSteps,
  freeHistoryLength,
  nextLessonStep,
  onPrevStep,
  onNextStep,
  onRestart,
}: StudyStepNavBarProps) {
  const { t } = useI18n();
  if (totalSteps <= 0) return null;

  const isAtEnd = stepIndex >= totalSteps && freeHistoryLength === 0;
  const progressPct = Math.round((Math.min(stepIndex, totalSteps) / totalSteps) * 100);

  return (
    <div
      data-testid="study-step-nav"
      className="shrink-0 grid grid-cols-[auto_1fr_auto] items-center gap-2.5 px-3 py-2 border-t border-line-subtle bg-surface-card"
    >
      <button
        type="button"
        data-testid="study-prev-step-btn"
        disabled={stepIndex <= 0 && freeHistoryLength === 0}
        onClick={onPrevStep}
        className="h-9 min-w-[92px] px-2.5 rounded-lg border border-line-strong bg-surface-subtle hover:bg-surface-inset text-stone-800 dark:text-stone-100 text-xs font-semibold inline-flex items-center justify-center gap-1 disabled:opacity-35 disabled:cursor-not-allowed transition-colors cursor-pointer"
      >
        <ChevronLeft className="w-4 h-4 shrink-0" />
        <span>{t.review.studyLab.prevStep}</span>
      </button>

      <div className="min-w-0 space-y-1 px-0.5">
        <div className="flex items-center justify-between text-[10px] text-stone-500 dark:text-stone-400">
          <span className="truncate">{t.review.studyLab.stepProgress}</span>
          <span className="font-mono tabular-nums shrink-0">
            {t.review.studyLab.stepOf
              .replace('{current}', String(stepIndex))
              .replace('{total}', String(totalSteps))}
          </span>
        </div>
        <div className="h-1 w-full rounded-full bg-surface-inset overflow-hidden">
          <div
            className="h-full rounded-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-200"
            style={{ width: `${progressPct}%` }}
          />
        </div>
      </div>

      <button
        type="button"
        data-testid="study-next-step-btn"
        disabled={freeHistoryLength > 0}
        onClick={() => {
          if (isAtEnd) {
            onRestart();
          } else {
            onNextStep();
          }
        }}
        className="h-9 min-w-[132px] px-3 rounded-lg bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5 disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
      >
        {isAtEnd ? (
          <>
            <RotateCcw className="w-3.5 h-3.5 shrink-0" />
            <span>{t.review.studyLab.restartStep}</span>
          </>
        ) : (
          <>
            <span>{t.review.studyLab.nextStep}</span>
            {nextLessonStep && (
              <span className="font-mono text-[11px] opacity-85 hidden sm:inline">
                {nextLessonStep.san}
              </span>
            )}
            <ChevronRight className="w-4 h-4 shrink-0" />
          </>
        )}
      </button>
    </div>
  );
}

export function StudyLessonTab({
  lesson,
  activeBranch,
  availableBranches,
  activeSteps,
  stepIndex,
  currentStep,
  nextLessonStep,
  freeHistory,
  onSelectMainLine,
  onSelectBranch,
  onSelectStepIndex,
}: StudyLessonTabProps) {
  const { t, locale } = useI18n();

  const totalSteps = activeSteps.length;

  const currentStepSanCode = currentStep
    ? `${currentStep.moveNumber}${currentStep.color === 'w' ? '.' : '...'} ${currentStep.san}`
    : null;
  const currentStepReadable = currentStep
    ? `${currentStep.moveNumber}. ${describeSanMove(currentStep.san, locale)}`
    : null;

  return (
    <div className="space-y-3">
      {lesson.truncatedInvalidCount && lesson.truncatedInvalidCount > 0 ? (
        <div className="rounded-lg border border-amber-500/35 bg-amber-500/8 px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] text-amber-800 dark:text-amber-200">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>
            {t.review.studyLab.truncatedWarning.replace(
              '{count}',
              String(lesson.truncatedInvalidCount),
            )}
          </span>
        </div>
      ) : null}

      {/* Main didactic step card — sober stone styling */}
      <div
        data-testid="study-step-bubble"
        className="rounded-xl border border-line-strong bg-surface-subtle p-3 space-y-2.5"
      >
        {freeHistory.length > 0 ? (
          <>
            <p className="font-semibold text-amber-700 dark:text-amber-300">
              {t.review.studyLab.exploringFreely}
            </p>
            <p className="font-mono text-[11px] text-stone-700 dark:text-stone-300">
              {freeHistory.map((m) => m.san).join(' ')}
            </p>
            <p className="text-[11px] text-stone-500 dark:text-stone-400">
              {t.review.studyLab.freeExploreHint}
            </p>
          </>
        ) : currentStep ? (
          <>
            <div className="flex items-start justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5 min-w-0">
                <span className="text-sm font-bold text-stone-900 dark:text-stone-100 leading-snug">
                  {currentStepReadable}
                </span>
                {currentStepSanCode && (
                  <span className="font-mono text-[11px] font-semibold px-1.5 py-0.5 rounded-md border border-line-subtle bg-surface-card text-stone-600 dark:text-stone-300">
                    {currentStepSanCode}
                  </span>
                )}
              </div>
              <span className="shrink-0 font-mono text-[11px] font-semibold tabular-nums px-1.5 py-0.5 rounded-md bg-surface-inset text-stone-600 dark:text-stone-300">
                {stepIndex}/{totalSteps}
              </span>
            </div>

            {activeBranch && (
              <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md border border-line-subtle bg-surface-card text-stone-700 dark:text-stone-300 text-[10px] font-semibold">
                <GitBranch className="w-3 h-3 text-stone-500" />
                {activeBranch.label}
              </span>
            )}

            {currentStep.comment && (
              <AiFormattedText
                text={currentStep.comment}
                className="text-xs text-stone-800 dark:text-stone-100 leading-relaxed"
              />
            )}

            {(currentStep.whiteIdea || currentStep.blackIdea) && (
              <div className="pt-2 border-t border-line-subtle space-y-1.5">
                {currentStep.whiteIdea && (
                  <div className="text-[11px] text-stone-600 dark:text-stone-300 leading-relaxed">
                    <strong className="text-stone-900 dark:text-stone-100 mr-1">
                      {t.review.aiReport.sections.whitePlan}:
                    </strong>
                    <AiFormattedText text={currentStep.whiteIdea} className="inline" />
                  </div>
                )}
                {currentStep.blackIdea && (
                  <div className="text-[11px] text-stone-600 dark:text-stone-300 leading-relaxed">
                    <strong className="text-stone-900 dark:text-stone-100 mr-1">
                      {t.review.aiReport.sections.blackPlan}:
                    </strong>
                    <AiFormattedText text={currentStep.blackIdea} className="inline" />
                  </div>
                )}
              </div>
            )}

            {currentStep.threat && (
              <div className="rounded-lg border border-amber-500/25 bg-amber-500/8 px-2.5 py-1.5 text-[11px] text-amber-800 dark:text-amber-200 leading-snug">
                <strong className="mr-1">{t.review.studyLab.threatLabel}:</strong>
                <AiFormattedText text={currentStep.threat} className="inline" />
              </div>
            )}
          </>
        ) : (
          <>
            <div className="flex items-center justify-between gap-2">
              <p className="font-bold text-stone-900 dark:text-stone-100">
                {t.review.studyLab.startTitle}
              </p>
              {totalSteps > 0 && (
                <span className="font-mono text-[11px] tabular-nums px-1.5 py-0.5 rounded-md bg-surface-inset text-stone-600 dark:text-stone-300">
                  0/{totalSteps}
                </span>
              )}
            </div>
            <AiFormattedText
              text={lesson.overview || t.review.studyLab.pressNextHint}
              className="text-xs text-stone-700 dark:text-stone-300 leading-relaxed"
            />
            {nextLessonStep && (
              <div className="pt-1.5 border-t border-line-subtle flex flex-wrap items-center gap-1.5 text-[11px] text-stone-600 dark:text-stone-300">
                <span className="font-semibold text-stone-900 dark:text-stone-100">
                  {t.review.studyLab.nextMoveLabel}:
                </span>
                <span>{describeSanMove(nextLessonStep.san, locale)}</span>
                <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-surface-card border border-line-subtle text-stone-600 dark:text-stone-300">
                  {nextLessonStep.moveNumber}
                  {nextLessonStep.color === 'w' ? '.' : '...'} {nextLessonStep.san}
                </span>
              </div>
            )}
          </>
        )}
      </div>

      {/* Variations (sober stone pills) */}
      {availableBranches.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 flex items-center gap-1">
            <GitBranch className="w-3 h-3" />
            {t.review.studyLab.variationsLabel}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={onSelectMainLine}
              className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                !activeBranch
                  ? 'border-line-strong bg-surface-inset text-stone-900 dark:text-stone-100 font-semibold'
                  : 'border-line-subtle bg-surface-subtle text-stone-600 dark:text-stone-400 hover:bg-surface-inset'
              }`}
            >
              {t.review.studyLab.mainLineLabel}
            </button>
            {availableBranches.map(({ branch }) => (
              <button
                key={branch.id}
                type="button"
                onClick={() => onSelectBranch(branch)}
                className={`px-2.5 py-1 rounded-lg border text-[11px] font-medium transition-colors cursor-pointer ${
                  activeBranch?.id === branch.id
                    ? 'border-line-strong bg-surface-inset text-stone-900 dark:text-stone-100 font-semibold'
                    : 'border-line-subtle bg-surface-subtle text-stone-600 dark:text-stone-400 hover:bg-surface-inset'
                }`}
              >
                {branch.label}
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Subtle optional move jump strip */}
      {activeSteps.length > 0 && (
        <div className="rounded-lg border border-line-subtle bg-surface-subtle/60 px-2.5 py-2 space-y-1.5">
          <div className="flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            <span>{t.review.studyLab.mainLineOptional}</span>
            <span className="font-mono tabular-nums normal-case">
              {t.review.studyLab.movesCount.replace('{count}', String(activeSteps.length))}
            </span>
          </div>
          <div className="flex flex-wrap gap-1">
            {activeSteps.map((step, idx) => {
              const active = freeHistory.length === 0 && stepIndex === idx + 1;
              const passed = freeHistory.length === 0 && stepIndex > idx + 1;
              return (
                <button
                  key={`${step.plyOffset}-${step.san}`}
                  type="button"
                  onClick={() => onSelectStepIndex(idx + 1)}
                  className={`px-1.5 py-0.5 rounded-md font-mono text-[11px] cursor-pointer transition-colors ${
                    active
                      ? 'bg-surface-inset border border-line-strong text-stone-950 dark:text-stone-50 font-bold'
                      : passed
                        ? 'text-stone-700 dark:text-stone-300 hover:bg-surface-inset'
                        : 'text-stone-500 dark:text-stone-400 hover:bg-surface-inset hover:text-stone-800 dark:hover:text-stone-200'
                  }`}
                >
                  {step.color === 'w' ? `${step.moveNumber}. ` : ''}
                  {step.san}
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}

export function StudyPlansTab({ lesson }: { lesson: StudyLesson }) {
  const { t, locale } = useI18n();

  const renderPlanList = (
    title: string,
    swatchClass: string,
    items: string[],
  ) => (
    <div className="rounded-xl border border-line-subtle bg-surface-subtle p-3 space-y-2.5">
      <div className="flex items-center justify-between gap-2">
        <p className="font-semibold text-xs text-stone-900 dark:text-stone-100 flex items-center gap-2">
          <span className={`w-2.5 h-2.5 rounded-[3px] border shrink-0 ${swatchClass}`} />
          <span>{title}</span>
        </p>
        <span className="px-2 py-0.5 rounded-md border border-line-subtle bg-surface-card text-[10px] font-medium text-stone-500 dark:text-stone-400 tabular-nums shrink-0">
          {t.review.studyLab.objectivesCount.replace('{count}', String(items.length))}
        </span>
      </div>
      <ol className="space-y-2">
        {items.map((plan, idx) => (
          <li key={idx} className="flex items-start gap-2 text-[11.5px] leading-relaxed text-stone-700 dark:text-stone-300">
            <span className="w-[18px] h-[18px] mt-0.5 rounded-md border border-line-strong bg-surface-card font-mono text-[10px] font-semibold text-stone-500 dark:text-stone-400 inline-flex items-center justify-center shrink-0">
              {idx + 1}
            </span>
            <AiFormattedText text={plan} className="flex-1 min-w-0" />
          </li>
        ))}
      </ol>
    </div>
  );

  return (
    <div className="space-y-3">
      {lesson.overview && (
        <div className="rounded-xl border border-line-subtle border-l-[3px] border-l-stone-400 dark:border-l-stone-500 bg-surface-subtle p-3 space-y-1">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            {t.review.studyLab.overviewHeading}
          </p>
          <AiFormattedText
            text={lesson.overview}
            className="text-xs text-stone-700 dark:text-stone-200 leading-relaxed"
          />
        </div>
      )}

      {lesson.whitePlans.length > 0 &&
        renderPlanList(
          t.review.studyLab.whitePlansHeading,
          'bg-stone-100 border-stone-400',
          lesson.whitePlans,
        )}

      {lesson.blackPlans.length > 0 &&
        renderPlanList(
          t.review.studyLab.blackPlansHeading,
          'bg-stone-800 border-stone-500',
          lesson.blackPlans,
        )}

      {lesson.commonMistakes.length > 0 && (
        <div className="space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400 px-0.5">
            {t.review.studyLab.commonMistakesTitle}
          </p>
          {lesson.commonMistakes.map((m, i) => {
            const rawLabel = m.moveLabel ?? m.san;
            const prefix = extractMovePrefix(rawLabel);
            const mistakeReadable = describeSanMove(m.san || rawLabel, locale);
            const betterReadable = m.betterSan ? describeSanMove(m.betterSan, locale) : null;

            return (
              <div
                key={i}
                className="rounded-xl border border-line-subtle border-l-[3px] border-l-rose-500/75 bg-surface-subtle p-3 space-y-2"
              >
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="px-1.5 py-0.5 rounded bg-rose-500/12 text-rose-700 dark:text-rose-300 text-[10px] font-semibold uppercase tracking-wide">
                    {t.review.studyLab.avoidBadge}
                  </span>
                  <span className="text-xs font-semibold text-stone-900 dark:text-stone-100">
                    {prefix ? `${prefix} ` : ''}
                    {mistakeReadable}
                  </span>
                  <span className="font-mono text-[10.5px] px-1.5 py-0.5 rounded bg-surface-card border border-line-subtle text-stone-600 dark:text-stone-300">
                    {rawLabel}
                  </span>
                </div>

                <AiFormattedText
                  text={m.whyBad}
                  className="text-[11.5px] text-stone-700 dark:text-stone-300 leading-relaxed"
                />

                {m.betterSan && betterReadable && (
                  <div className="rounded-lg border border-line-subtle bg-surface-card px-2.5 py-1.5 flex flex-wrap items-center gap-1.5 text-[11px]">
                    <span className="font-semibold text-emerald-700 dark:text-emerald-400">
                      {t.review.studyLab.preferLabel}:
                    </span>
                    <span className="text-stone-800 dark:text-stone-100 font-medium">
                      {betterReadable}
                    </span>
                    <span className="font-mono text-[10.5px] px-1.5 py-0.2 rounded bg-surface-inset text-stone-600 dark:text-stone-300">
                      {m.betterSan}
                    </span>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function StudyAskTab({
  suggestedQuestions,
  qaList,
  questionBusy,
  onAskQuestion,
}: {
  suggestedQuestions?: string[];
  qaList: StudyQaEntry[];
  questionBusy: boolean;
  onAskQuestion: (q: string) => void;
}) {
  const { t } = useI18n();
  const [showSuggestionsWhenHasChat, setShowSuggestionsWhenHasChat] = useState(false);

  const hasSuggestions = Boolean(suggestedQuestions && suggestedQuestions.length > 0);
  const suggestionsVisible = hasSuggestions && (qaList.length === 0 || showSuggestionsWhenHasChat);

  return (
    <div className="space-y-3">
      {hasSuggestions && (
        <div className="space-y-2">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              {t.review.studyLab.suggestionsHeading}
            </span>
            {qaList.length > 0 && (
              <button
                type="button"
                onClick={() => setShowSuggestionsWhenHasChat((v) => !v)}
                className="inline-flex items-center gap-1 text-[10.5px] font-medium text-stone-500 hover:text-stone-800 dark:text-stone-400 dark:hover:text-stone-200 transition-colors cursor-pointer"
              >
                {showSuggestionsWhenHasChat ? (
                  <>
                    <span>{t.review.studyLab.hideSuggestions}</span>
                    <ChevronUp className="w-3 h-3" />
                  </>
                ) : (
                  <>
                    <span>{t.review.studyLab.showSuggestions}</span>
                    <ChevronDown className="w-3 h-3" />
                  </>
                )}
              </button>
            )}
          </div>

          {suggestionsVisible && (
            <div className="flex flex-col gap-1.5">
              {suggestedQuestions!.map((sq, i) => (
                <button
                  key={i}
                  type="button"
                  disabled={questionBusy}
                  onClick={() => onAskQuestion(sq)}
                  className="group w-full rounded-xl border border-line-subtle bg-surface-subtle hover:bg-surface-inset hover:border-line-strong px-3 py-2.5 text-left flex items-start justify-between gap-2.5 transition-colors cursor-pointer disabled:opacity-50"
                >
                  <AiFormattedText
                    text={sq}
                    className="text-[11.5px] text-stone-800 dark:text-stone-100 leading-snug flex-1 min-w-0"
                  />
                  <ArrowRight className="w-3.5 h-3.5 text-stone-400 group-hover:text-stone-700 dark:group-hover:text-stone-200 shrink-0 mt-0.5 transition-colors" />
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {qaList.length === 0 && !questionBusy && (
        <p className="text-[11px] text-stone-500 dark:text-stone-400 px-0.5 leading-relaxed">
          {t.review.studyLab.askEmptyHint}
        </p>
      )}

      {qaList.length > 0 && (
        <div className="space-y-2.5 pt-1 border-t border-line-subtle">
          {qaList.map((item) => (
            <div key={item.id} className="flex flex-col gap-1.5">
              <div className="self-end max-w-[92%] rounded-xl rounded-br-xs border border-line-strong bg-surface-inset px-3 py-2 text-[11.5px] text-stone-900 dark:text-stone-100 leading-snug">
                {item.question}
              </div>
              <div className="rounded-xl rounded-tl-xs border border-line-subtle bg-surface-subtle p-3 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[10.5px] font-semibold text-stone-600 dark:text-stone-300">
                    {t.review.studyLab.coachLabel}
                  </span>
                  {item.moveLabel && (
                    <span className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-surface-card border border-line-subtle text-stone-500 dark:text-stone-400">
                      {t.review.studyLab.positionLabel} · {item.moveLabel}
                    </span>
                  )}
                </div>
                <AiFormattedText
                  text={item.answer}
                  className="text-[11.5px] text-stone-800 dark:text-stone-100 leading-relaxed"
                />
              </div>
            </div>
          ))}
        </div>
      )}

      {questionBusy && (
        <div className="rounded-xl border border-line-subtle bg-surface-subtle px-3 py-2 text-[11px] font-medium text-stone-600 dark:text-stone-300 animate-pulse">
          {t.review.studyLab.askingPosition}
        </div>
      )}
    </div>
  );
}
