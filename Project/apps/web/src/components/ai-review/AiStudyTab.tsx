import { useEffect, useState } from 'react';
import type { StudyLesson, StudyPerspective } from '@chess/review-core';
import { ArrowRight, GraduationCap, Sparkles, Trash2 } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import type { HolisticStudyPlanItem } from '../../services/aiCoach';
import type { SavedStudyLessonEntry } from '../../services/storage';
import type { StudyLabLaunchRequest } from '../StudyBoardModal';
import { SegmentedControl } from '../ui';
import { AiFormattedText } from './AiFormattedText';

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

type LibraryView = 'saved' | 'verified';

function formatSavedDate(
  isoDate: string,
  locale: 'pt-BR' | 'en',
  labels: { today: string; yesterday: string },
): string {
  const date = new Date(isoDate);
  if (Number.isNaN(date.getTime())) return '';
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfItem = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diffDays = Math.round((startOfToday - startOfItem) / 86_400_000);
  if (diffDays === 0) return labels.today;
  if (diffDays === 1) return labels.yesterday;
  return date.toLocaleDateString(locale, { day: '2-digit', month: '2-digit' });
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
  const { t, locale } = useI18n();
  const [studyTopicInput, setStudyTopicInput] = useState('');
  const [studyPerspective, setStudyPerspective] = useState<StudyPerspective>('both');
  const [libraryView, setLibraryView] = useState<LibraryView>(() =>
    savedLessons.length > 0 ? 'saved' : 'verified',
  );
  const [userChoseTab, setUserChoseTab] = useState(false);

  useEffect(() => {
    if (!userChoseTab && savedLessons.length > 0) {
      setLibraryView('saved');
    }
  }, [savedLessons.length, userChoseTab]);

  return (
    <div data-testid="ai-section-study" className="space-y-3.5">
      {studyPlan.length > 0 && (
        <div className="space-y-2">
          <p className="text-[10px] font-semibold uppercase tracking-wider text-stone-500 dark:text-stone-400">
            {t.review.aiReport.sections.studyPlan}
          </p>
          {studyPlan.map((item, idx) => (
            <div
              key={`${item.title}-${idx}`}
              className="rounded-xl border border-line-subtle bg-surface-subtle p-3 space-y-2"
            >
              <div className="flex items-start justify-between gap-2">
                <span className="font-semibold text-xs text-stone-900 dark:text-stone-100 leading-snug">
                  {item.title}
                </span>
                <span className="px-2 py-0.5 rounded-md border border-line-subtle bg-surface-card text-stone-600 dark:text-stone-300 text-[10px] font-medium shrink-0">
                  {t.review.aiReport.focusAreas[item.focusArea]}
                </span>
              </div>
              <AiFormattedText
                text={item.reason}
                className="text-[11px] text-stone-600 dark:text-stone-300 leading-relaxed"
              />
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
                className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-line-strong bg-surface-card hover:bg-surface-inset text-stone-800 dark:text-stone-100 text-[11px] font-semibold transition-colors cursor-pointer"
              >
                <GraduationCap className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                {t.review.studyLab.studyOnBoardBtn}
              </button>
            </div>
          ))}
        </div>
      )}

      {/* Sober stone Study Lab launcher */}
      <div className="rounded-xl border border-line-subtle bg-surface-subtle p-3 space-y-2.5">
        <div className="space-y-0.5">
          <p className="text-xs font-semibold text-stone-900 dark:text-stone-100 flex items-center gap-1.5">
            <GraduationCap className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
            {t.review.studyLab.launcherTitle}
          </p>
          <p className="text-[11px] text-stone-600 dark:text-stone-400 leading-snug">
            {t.review.studyLab.launcherSubtitle}
          </p>
        </div>

        <input
          type="text"
          data-testid="study-launcher-topic-input"
          value={studyTopicInput}
          onChange={(e) => setStudyTopicInput(e.target.value)}
          placeholder={t.review.studyLab.topicPlaceholder}
          className="w-full rounded-lg border border-line-strong bg-surface-card px-2.5 py-1.5 text-xs text-stone-900 dark:text-stone-100 placeholder:text-stone-400 dark:placeholder:text-stone-500"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <SegmentedControl
            size="xs"
            value={studyPerspective}
            onChange={setStudyPerspective}
            options={(['w', 'b', 'both'] as const).map((p) => ({
              value: p,
              label: t.review.studyLab.perspectives[p],
            }))}
          />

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
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-600 dark:bg-emerald-600 dark:hover:bg-emerald-500 text-white text-[11px] font-semibold disabled:opacity-40 transition-colors cursor-pointer"
          >
            <Sparkles className="w-3.5 h-3.5" />
            {t.review.studyLab.openBoardBtn}
          </button>
        </div>
      </div>

      {/* Library switch: My saved lessons vs Verified presets */}
      <div className="space-y-2.5">
        <SegmentedControl
          fullWidth
          size="xs"
          value={libraryView}
          onChange={(next) => {
            setUserChoseTab(true);
            setLibraryView(next);
          }}
          options={[
            {
              value: 'saved' as LibraryView,
              label: `${t.review.studyLab.myLessonsTab} (${savedLessons.length})`,
              testId: 'study-library-saved-tab',
            },
            {
              value: 'verified' as LibraryView,
              label: `${t.review.studyLab.verifiedTab} (${studyPresets.length})`,
              testId: 'study-library-verified-tab',
            },
          ]}
        />

        {libraryView === 'saved' ? (
          savedLessons.length === 0 ? (
            <div className="rounded-xl border border-line-subtle bg-surface-subtle/60 px-3 py-4 text-center space-y-1">
              <p className="text-[11px] text-stone-500 dark:text-stone-400 leading-relaxed">
                {t.review.studyLab.noSavedLessonsHint}
              </p>
            </div>
          ) : (
            <div className="space-y-2">
              {savedLessons.map((entry) => {
                const dateLabel = formatSavedDate(entry.createdAt, locale, {
                  today: t.review.studyLab.dateToday,
                  yesterday: t.review.studyLab.dateYesterday,
                });
                const openLesson = () =>
                  onOpenStudyLab({
                    topic: entry.lesson.title,
                    savedLesson: entry.lesson,
                    perspective: entry.lesson.perspective,
                  });

                return (
                  <div
                    key={entry.id}
                    data-testid={`saved-lesson-${entry.id}`}
                    className="rounded-xl border border-line-subtle bg-surface-subtle p-3 space-y-2"
                  >
                    <div className="space-y-1">
                      <button
                        type="button"
                        onClick={openLesson}
                        className="text-left text-xs font-semibold text-stone-900 dark:text-stone-100 hover:text-emerald-700 dark:hover:text-emerald-400 leading-snug transition-colors cursor-pointer"
                      >
                        {entry.lesson.title}
                      </button>
                      {entry.lesson.overview && (
                        <p className="text-[11px] text-stone-600 dark:text-stone-400 line-clamp-2 leading-snug">
                          {entry.lesson.overview}
                        </p>
                      )}
                    </div>

                    <div className="pt-2 border-t border-line-subtle flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <span className="px-2 py-0.5 rounded-md border border-line-subtle bg-surface-card text-[10px] font-medium text-stone-600 dark:text-stone-300 tabular-nums">
                          {t.review.studyLab.movesCount.replace(
                            '{count}',
                            String(entry.lesson.mainLine.length),
                          )}
                        </span>
                        <span className="px-2 py-0.5 rounded-md border border-line-subtle bg-surface-card text-[10px] font-medium text-stone-600 dark:text-stone-300">
                          {t.review.studyLab.perspectives[entry.lesson.perspective]}
                        </span>
                        {dateLabel && (
                          <span className="px-2 py-0.5 rounded-md border border-line-subtle bg-surface-card text-[10px] font-medium text-stone-500 dark:text-stone-400">
                            {dateLabel}
                          </span>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5 shrink-0">
                        <button
                          type="button"
                          onClick={openLesson}
                          className="h-7 px-2.5 rounded-lg border border-line-strong bg-surface-card hover:bg-surface-inset text-stone-900 dark:text-stone-100 text-[11px] font-semibold inline-flex items-center gap-1 transition-colors cursor-pointer"
                        >
                          <span>{t.review.studyLab.openLessonBtn}</span>
                          <ArrowRight className="w-3 h-3" />
                        </button>
                        <button
                          type="button"
                          onClick={() => void onDeleteSavedLesson(entry.id)}
                          title={t.history.delete}
                          aria-label={t.history.delete}
                          className="h-7 w-7 rounded-lg border border-line-subtle text-stone-400 hover:text-rose-600 dark:hover:text-rose-400 hover:bg-rose-500/10 hover:border-rose-500/30 flex items-center justify-center transition-colors cursor-pointer shrink-0"
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )
        ) : (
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
                className="text-left rounded-xl border border-line-subtle bg-surface-subtle hover:bg-surface-inset hover:border-line-strong p-2.5 transition-colors space-y-1 cursor-pointer"
              >
                <div className="flex items-center justify-between gap-1.5">
                  <span className="text-[11.5px] font-semibold text-stone-900 dark:text-stone-100 truncate">
                    {preset.title}
                  </span>
                  <span className="px-1.5 py-0.5 rounded-md border border-line-subtle bg-surface-card text-stone-600 dark:text-stone-300 text-[10px] font-medium shrink-0">
                    {preset.eco ?? t.review.studyLab.categories[preset.category ?? 'endgame']}
                  </span>
                </div>
                <p className="text-[10.5px] text-stone-500 dark:text-stone-400 line-clamp-2 leading-snug">
                  {preset.overview}
                </p>
              </button>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}
