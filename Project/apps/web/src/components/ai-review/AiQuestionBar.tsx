import { useEffect, useRef, useState, type FormEvent } from 'react';
import { MessageSquare, Send } from 'lucide-react';
import { useI18n } from '../../i18n/I18nContext';
import type { HolisticFollowUpItem } from '../../services/aiCoach';

interface AiQuestionBarProps {
  followUps: HolisticFollowUpItem[];
  questionBusy: boolean;
  aiConfigured: boolean;
  readOnlyShared: boolean;
  onAskQuestion: (question: string) => Promise<void>;
  onJumpToPly: (ply: number) => void;
}

export function AiQuestionBar({
  followUps,
  questionBusy,
  aiConfigured,
  readOnlyShared,
  onAskQuestion,
  onJumpToPly,
}: AiQuestionBarProps) {
  const { t } = useI18n();
  const [qaDrawerOpen, setQaDrawerOpen] = useState(false);
  const [questionInput, setQuestionInput] = useState('');
  const prevFollowUpCountRef = useRef(followUps.length);

  useEffect(() => {
    if (followUps.length > prevFollowUpCountRef.current) {
      setQaDrawerOpen(true);
    }
    prevFollowUpCountRef.current = followUps.length;
  }, [followUps.length]);

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const q = questionInput.trim();
    if (!q || questionBusy) return;
    setQuestionInput('');
    setQaDrawerOpen(true);
    await onAskQuestion(q);
  };

  return (
    <>
      {qaDrawerOpen && (followUps.length > 0 || questionBusy) && (
        <div
          data-testid="ai-qa-drawer"
          className="shrink-0 max-h-[200px] overflow-y-auto border-t border-stone-200 dark:border-stone-800 bg-stone-50 dark:bg-[#191815] px-3 py-2 space-y-2"
        >
          <div className="flex items-center justify-between gap-2">
            <span className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400">
              {t.review.aiReport.sections.qa} ({followUps.length})
            </span>
            <button
              type="button"
              onClick={() => setQaDrawerOpen(false)}
              className="text-[10px] font-semibold text-stone-500 hover:text-stone-800 dark:hover:text-stone-200 cursor-pointer"
            >
              {t.review.activeMoveBubble.collapse}
            </button>
          </div>
          {followUps.map((item) => (
            <div
              key={item.id}
              data-testid="ai-followup-item"
              className="rounded-lg border border-stone-200 dark:border-stone-700 bg-white dark:bg-stone-900/70 p-2 space-y-1 text-xs"
            >
              <div className="flex items-center justify-between gap-2 border-b border-stone-200/80 dark:border-stone-800 pb-1">
                <p className="font-semibold text-[11px] leading-snug">{item.question}</p>
                {item.ply && item.moveLabel && (
                  <button
                    type="button"
                    onClick={() => onJumpToPly(item.ply!)}
                    className="font-mono text-[10px] px-1.5 py-0.5 rounded bg-stone-200 dark:bg-stone-800 shrink-0 cursor-pointer"
                  >
                    {item.moveLabel}
                  </button>
                )}
              </div>
              {item.verifiedCandidate && (
                <p className="text-[10px] text-emerald-700 dark:text-emerald-300 font-medium">
                  {t.review.stockfishVerifiedLabel}:{' '}
                  <strong className="font-mono">{item.verifiedCandidate.san}</strong> (
                  {item.verifiedCandidate.evalText}) ·{' '}
                  <span className="font-mono text-stone-500 dark:text-stone-400">
                    {item.verifiedCandidate.lineSan.join(' ')}
                  </span>
                </p>
              )}
              <p className="text-[11px] text-stone-800 dark:text-stone-100 leading-relaxed">
                {item.aiText}
              </p>
            </div>
          ))}
          {questionBusy && (
            <p className="text-[11px] font-medium text-emerald-600 dark:text-emerald-300">
              {t.review.aiReport.qaAsking}
            </p>
          )}
        </div>
      )}

      {!readOnlyShared && (
        <form
          data-testid="ai-question-form"
          onSubmit={(e) => void handleSubmit(e)}
          className="shrink-0 flex items-center gap-1.5 px-2.5 py-2 border-t border-line-subtle bg-surface-subtle"
        >
          {followUps.length > 0 && (
            <button
              type="button"
              data-testid="ai-qa-drawer-toggle"
              onClick={() => setQaDrawerOpen((v) => !v)}
              title={t.review.aiReport.sections.qa}
              className={`h-8 px-2 rounded-lg border text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 cursor-pointer ${
                qaDrawerOpen
                  ? 'border-emerald-500 bg-emerald-500/15 text-emerald-700 dark:text-emerald-300'
                  : 'border-stone-300 dark:border-stone-700 text-stone-600 dark:text-stone-300 hover:bg-stone-100 dark:hover:bg-stone-800'
              }`}
            >
              <MessageSquare className="w-3.5 h-3.5" />
              <span className="font-mono">{followUps.length}</span>
            </button>
          )}
          <input
            type="text"
            data-testid="ai-question-input"
            value={questionInput}
            onChange={(e) => setQuestionInput(e.target.value)}
            placeholder={
              aiConfigured
                ? t.review.aiReport.qaPlaceholder
                : t.review.aiReport.configureAiBtn
            }
            disabled={!aiConfigured || questionBusy}
            className="flex-1 min-w-0 rounded-lg border border-stone-300 dark:border-stone-700 bg-white dark:bg-stone-900 px-2.5 py-1.5 text-xs disabled:opacity-60"
          />
          <button
            type="submit"
            data-testid="ai-question-submit"
            disabled={!aiConfigured || questionBusy || !questionInput.trim()}
            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold disabled:opacity-40 cursor-pointer shrink-0"
          >
            <Send className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{t.review.aiReport.qaSubmitBtn}</span>
          </button>
        </form>
      )}
    </>
  );
}
