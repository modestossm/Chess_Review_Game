import type { Square } from '@chess/chess-core';
import type {
  StudyLesson,
  ValidatedStudyBranch,
  ValidatedStudyStep,
} from '@chess/review-core';
import { AlertTriangle, GitBranch } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';

export interface StudyQaEntry {
  id: string;
  question: string;
  fen: string;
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
  const { t } = useI18n();

  return (
    <div className="space-y-3">
      {lesson.truncatedInvalidCount && lesson.truncatedInvalidCount > 0 ? (
        <div className="rounded-lg border border-amber-500/40 bg-amber-500/10 px-2.5 py-1.5 flex items-center gap-1.5 text-[11px] text-amber-800 dark:text-amber-200">
          <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
          <span>
            {t.review.studyLab.truncatedWarning.replace(
              '{count}',
              String(lesson.truncatedInvalidCount),
            )}
          </span>
        </div>
      ) : null}

      <div
        data-testid="study-step-bubble"
        className="rounded-xl border border-emerald-500/35 bg-white dark:bg-[#191714] p-3 space-y-2 shadow-xs"
      >
        {freeHistory.length > 0 ? (
          <>
            <p className="font-bold text-amber-600 dark:text-amber-400">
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
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-sm font-extrabold">
                {currentStep.moveNumber}
                {currentStep.color === 'w' ? '.' : '...'} {currentStep.san}
              </span>
              {activeBranch && (
                <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-semibold">
                  <GitBranch className="w-3 h-3" />
                  {activeBranch.label}
                </span>
              )}
            </div>
            {currentStep.comment && (
              <p className="text-stone-800 dark:text-stone-100 leading-relaxed">
                {currentStep.comment}
              </p>
            )}
            {currentStep.whiteIdea && (
              <p className="text-[11px] text-stone-600 dark:text-stone-300">
                <strong className="text-stone-900 dark:text-stone-100">
                  {t.review.aiReport.sections.whitePlan}:
                </strong>{' '}
                {currentStep.whiteIdea}
              </p>
            )}
            {currentStep.blackIdea && (
              <p className="text-[11px] text-stone-600 dark:text-stone-300">
                <strong className="text-stone-900 dark:text-stone-100">
                  {t.review.aiReport.sections.blackPlan}:
                </strong>{' '}
                {currentStep.blackIdea}
              </p>
            )}
            {currentStep.threat && (
              <p className="text-[11px] text-amber-700 dark:text-amber-300">
                <strong>{t.review.studyLab.threatLabel}:</strong> {currentStep.threat}
              </p>
            )}
          </>
        ) : (
          <>
            <p className="font-bold text-stone-900 dark:text-stone-100">
              {t.review.studyLab.startTitle}
            </p>
            <p className="text-stone-600 dark:text-stone-300 leading-relaxed">
              {lesson.overview || t.review.studyLab.pressNextHint}
            </p>
            {nextLessonStep && (
              <p className="text-[11px] text-emerald-600 dark:text-emerald-300 font-semibold">
                {t.review.studyLab.nextMoveLabel}:{' '}
                <span className="font-mono">
                  {nextLessonStep.moveNumber}
                  {nextLessonStep.color === 'w' ? '.' : '...'} {nextLessonStep.san}
                </span>
              </p>
            )}
          </>
        )}
      </div>

      {availableBranches.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 flex items-center gap-1">
            <GitBranch className="w-3 h-3" />
            {t.review.studyLab.variationsLabel}
          </p>
          <div className="flex flex-wrap gap-1.5">
            <button
              type="button"
              onClick={onSelectMainLine}
              className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                !activeBranch
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-200'
                  : 'border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              {t.review.studyLab.mainLineLabel}
            </button>
            {availableBranches.map(({ branch }) => (
              <button
                key={branch.id}
                type="button"
                onClick={() => onSelectBranch(branch)}
                className={`px-2 py-1 rounded-lg border text-[11px] font-semibold cursor-pointer ${
                  activeBranch?.id === branch.id
                    ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-200'
                    : 'border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
                }`}
              >
                {branch.label}
              </button>
            ))}
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-1">
        {activeSteps.map((step, idx) => {
          const active = freeHistory.length === 0 && stepIndex === idx + 1;
          return (
            <button
              key={`${step.plyOffset}-${step.san}`}
              type="button"
              onClick={() => onSelectStepIndex(idx + 1)}
              className={`px-2 py-1 rounded-md font-mono text-[11px] font-semibold cursor-pointer transition ${
                active
                  ? 'bg-emerald-600 text-white'
                  : 'bg-stone-200/80 dark:bg-stone-800 text-stone-800 dark:text-stone-100 hover:bg-emerald-500/20'
              }`}
            >
              {step.color === 'w' ? `${step.moveNumber}. ` : ''}
              {step.san}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function StudyPlansTab({ lesson }: { lesson: StudyLesson }) {
  const { t } = useI18n();

  return (
    <div className="space-y-3">
      {lesson.overview && (
        <p className="text-stone-700 dark:text-stone-200 leading-relaxed">{lesson.overview}</p>
      )}

      {lesson.whitePlans.length > 0 && (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/50 p-2.5 space-y-1">
          <p className="font-bold text-[11px] flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-stone-100 border border-stone-400" />
            {t.review.aiReport.sections.whitePlan}
          </p>
          <ul className="list-disc pl-4 space-y-1 text-[11px] text-stone-700 dark:text-stone-300">
            {lesson.whitePlans.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      {lesson.blackPlans.length > 0 && (
        <div className="rounded-xl border border-stone-200 dark:border-stone-800 bg-white dark:bg-stone-900/50 p-2.5 space-y-1">
          <p className="font-bold text-[11px] flex items-center gap-1.5">
            <span className="w-2.5 h-2.5 rounded-xs bg-stone-800 border border-stone-500" />
            {t.review.aiReport.sections.blackPlan}
          </p>
          <ul className="list-disc pl-4 space-y-1 text-[11px] text-stone-700 dark:text-stone-300">
            {lesson.blackPlans.map((p, i) => (
              <li key={i}>{p}</li>
            ))}
          </ul>
        </div>
      )}

      {lesson.commonMistakes.length > 0 && (
        <div className="space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-rose-500">
            {t.review.studyLab.commonMistakesTitle}
          </p>
          {lesson.commonMistakes.map((m, i) => (
            <div
              key={i}
              className="rounded-lg border border-rose-500/30 bg-rose-500/5 p-2 space-y-0.5 text-[11px]"
            >
              <p className="font-bold text-rose-700 dark:text-rose-300">
                {m.moveLabel ?? m.san}
              </p>
              <p className="text-stone-700 dark:text-stone-300">{m.whyBad}</p>
              {m.betterSan && (
                <p className="text-[10px] text-emerald-700 dark:text-emerald-400">
                  <strong>{t.review.aiReport.sections.betterIdea}:</strong>{' '}
                  <span className="font-mono">{m.betterSan}</span>
                </p>
              )}
            </div>
          ))}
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

  return (
    <div className="space-y-2.5">
      {suggestedQuestions && suggestedQuestions.length > 0 && (
        <div className="flex flex-wrap gap-1.5">
          {suggestedQuestions.map((sq, i) => (
            <button
              key={i}
              type="button"
              disabled={questionBusy}
              onClick={() => onAskQuestion(sq)}
              className="px-2 py-1 rounded-lg border border-emerald-500/30 bg-emerald-500/5 hover:bg-emerald-500/15 text-[11px] text-left cursor-pointer disabled:opacity-50"
            >
              {sq}
            </button>
          ))}
        </div>
      )}

      {qaList.length === 0 && !questionBusy && (
        <p className="text-[11px] text-stone-500 dark:text-stone-400">
          {t.review.studyLab.askEmptyHint}
        </p>
      )}

      {qaList.map((item) => (
        <div
          key={item.id}
          className="rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900/60 p-2.5 space-y-1"
        >
          <p className="font-semibold text-[11px] border-b border-stone-200/80 dark:border-stone-800 pb-1">
            {item.question}
          </p>
          <p className="text-[11px] text-stone-700 dark:text-stone-200 leading-relaxed">
            {item.answer}
          </p>
        </div>
      ))}

      {questionBusy && (
        <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-300">
          {t.review.studyLab.askingPosition}
        </p>
      )}
    </div>
  );
}
