import { useState } from 'react';
import type { StudyLesson, StudyPerspective } from '@chess/review-core';
import { GraduationCap, Sparkles, Trash2 } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import type { HolisticStudyPlanItem } from '../../services/aiCoach';
import type { SavedStudyLessonEntry } from '../../services/storage';
import type { StudyLabLaunchRequest } from '../StudyBoardModal';

interface AiStudyTabProps {
  studyPlan: HolisticStudyPlanItem[];
  humanColor?: 'w' | 'b' | null;
  gameContextSummary: string;
  aiConfigured: boolean;
  studyPresets: StudyLesson[];
  savedLessons: SavedStudyLessonEntry[];
  onDeleteSavedLesson: (id: string) => Promise<void>;
  onOpenStudyLab: (req: StudyLabLaunchRequest) => void;
}

export function AiStudyTab({
  studyPlan,
  humanColor,
  gameContextSummary,
  aiConfigured,
  studyPresets,
  savedLessons,
  onDeleteSavedLesson,
  onOpenStudyLab,
}: AiStudyTabProps) {
  const { t } = useI18n();
  const [studyTopicInput, setStudyTopicInput] = useState('');
  const [studyPerspective, setStudyPerspective] = useState<StudyPerspective>('both');

  return (
    <div data-testid="ai-section-study" className="space-y-4">
      {studyPlan.length > 0 && (
        <div className="space-y-2">
          <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            {t.review.aiReport.sections.studyPlan}
          </p>
          {studyPlan.map((item, idx) => (
            <div
              key={`${item.title}-${idx}`}
              className="rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-900/50 p-2.5 space-y-1.5"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-xs">{item.title}</span>
                <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold uppercase shrink-0">
                  {t.review.aiReport.focusAreas[item.focusArea]}
                </span>
              </div>
              <p className="text-[11px] text-stone-600 dark:text-stone-300 leading-snug">
                {item.reason}
              </p>
              <button
                type="button"
                onClick={() =>
                  onOpenStudyLab({
                    topic: item.title,
                    perspective: humanColor ?? 'both',
                    gameContextSummary: `${gameContextSummary} · ${item.reason}`,
                    autoGenerate: aiConfigured,
                  })
                }
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold cursor-pointer"
              >
                <GraduationCap className="w-3.5 h-3.5" />
                {t.review.studyLab.studyOnBoardBtn}
              </button>
            </div>
          ))}
        </div>
      )}

      <div className="space-y-3">
        <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/5 p-3 space-y-2.5">
          <div className="space-y-0.5">
            <p className="text-xs font-bold flex items-center gap-1.5">
              <GraduationCap className="w-4 h-4 text-emerald-500" />
              {t.review.studyLab.launcherTitle}
            </p>
            <p className="text-[11px] text-stone-600 dark:text-stone-300 leading-snug">
              {t.review.studyLab.launcherSubtitle}
            </p>
          </div>

          <input
            type="text"
            data-testid="study-launcher-topic-input"
            value={studyTopicInput}
            onChange={(e) => setStudyTopicInput(e.target.value)}
            placeholder={t.review.studyLab.topicPlaceholder}
            className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-xs"
          />

          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="inline-flex items-center rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 p-0.5 text-[10px]">
              {(['w', 'b', 'both'] as const).map((p) => (
                <button
                  key={p}
                  type="button"
                  onClick={() => setStudyPerspective(p)}
                  className={`px-2 py-0.5 rounded font-semibold cursor-pointer ${
                    studyPerspective === p
                      ? 'bg-emerald-600 text-white'
                      : 'text-stone-600 dark:text-stone-400'
                  }`}
                >
                  {t.review.studyLab.perspectives[p]}
                </button>
              ))}
            </div>

            <button
              type="button"
              data-testid="study-launcher-open-btn"
              disabled={!studyTopicInput.trim()}
              onClick={() => {
                onOpenStudyLab({
                  topic: studyTopicInput.trim(),
                  perspective: studyPerspective,
                  gameContextSummary,
                  autoGenerate: aiConfigured,
                });
              }}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-bold disabled:opacity-40 cursor-pointer"
            >
              <Sparkles className="w-3.5 h-3.5" />
              {t.review.studyLab.openBoardBtn}
            </button>
          </div>
        </div>

        <div className="space-y-1.5">
          <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            {t.review.studyLab.presetsTitle}
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
            {studyPresets.map((preset) => (
              <button
                key={preset.id}
                type="button"
                data-testid={`study-preset-${preset.id}`}
                onClick={() =>
                  onOpenStudyLab({
                    topic: preset.title,
                    presetId: preset.id,
                    perspective: preset.perspective,
                    gameContextSummary,
                  })
                }
                className="text-left rounded-xl border border-stone-200 dark:border-stone-800 bg-stone-50/80 dark:bg-stone-900/60 hover:border-emerald-500/50 hover:bg-emerald-500/5 p-2.5 transition space-y-0.5 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11px] font-bold truncate">{preset.title}</span>
                  <span className="px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[10px] font-bold uppercase shrink-0">
                    {preset.eco ?? t.review.studyLab.categories[preset.category ?? 'endgame']}
                  </span>
                </div>
                <p className="text-[10px] text-stone-500 dark:text-stone-400 line-clamp-2 leading-snug">
                  {preset.overview}
                </p>
              </button>
            ))}
          </div>
        </div>

        {savedLessons.length > 0 && (
          <div className="space-y-1.5">
            <p className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              {t.review.studyLab.savedLessonsTitle}
            </p>
            <div className="space-y-1">
              {savedLessons.map((entry) => (
                <div
                  key={entry.id}
                  className="flex items-center justify-between gap-2 rounded-lg border border-stone-200 dark:border-stone-800 bg-stone-50/60 dark:bg-stone-900/40 px-2.5 py-1.5"
                >
                  <button
                    type="button"
                    onClick={() =>
                      onOpenStudyLab({
                        topic: entry.lesson.title,
                        savedLesson: entry.lesson,
                        perspective: entry.lesson.perspective,
                      })
                    }
                    className="text-left min-w-0 flex-1 hover:text-emerald-500 cursor-pointer"
                  >
                    <span className="block text-[11px] font-bold truncate">
                      {entry.lesson.title}
                    </span>
                    <span className="block text-[10px] text-stone-500 dark:text-stone-400 font-mono truncate">
                      {entry.lesson.mainLine.length} plies{entry.model ? ` · ${entry.model}` : ''}
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void onDeleteSavedLesson(entry.id)}
                    title={t.history.delete}
                    className="p-1 rounded text-stone-400 hover:text-rose-500 hover:bg-rose-500/10 cursor-pointer shrink-0"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
