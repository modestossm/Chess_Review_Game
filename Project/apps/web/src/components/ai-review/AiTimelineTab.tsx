import { useEffect, useMemo, useRef, useState } from 'react';
import {
  buildLocalExplanation,
  type CompactMoveDigest,
  type GamePhase,
  type HolisticGameDigest,
  type OpeningInfo,
  type ReviewedMove,
} from '@chess/review-core';
import { useI18n } from '../../i18n/I18nContext';
import { CATEGORY_VISUALS } from '../categoryVisuals';
import { AiFormattedText } from './AiFormattedText';

const CRITICAL_CATS = new Set(['brilliant', 'great', 'inaccuracy', 'mistake', 'miss', 'blunder']);
type MoveTimelineFilter = 'all' | 'commented' | 'critical';

interface AiTimelineTabProps {
  digest: HolisticGameDigest;
  opening?: OpeningInfo | null;
  activePly: number;
  reviewedByPly: Map<number, ReviewedMove>;
  noteByPly: Map<number, { contextNote: string; connectionToGame?: string }>;
  readOnlyShared: boolean;
  aiConfigured: boolean;
  explainingPly: number | null;
  onJumpToPly: (ply: number) => void;
  onExplainRoutineMove: (move: CompactMoveDigest) => Promise<void>;
}

export function AiTimelineTab({
  digest,
  opening,
  activePly,
  reviewedByPly,
  noteByPly,
  readOnlyShared,
  aiConfigured,
  explainingPly,
  onJumpToPly,
  onExplainRoutineMove,
}: AiTimelineTabProps) {
  const { t, locale } = useI18n();
  const [timelineFilter, setTimelineFilter] = useState<MoveTimelineFilter>('all');
  const timelineRowRefs = useRef<Map<number, HTMLDivElement>>(new Map());

  useEffect(() => {
    if (activePly <= 0) return;
    timelineRowRefs.current.get(activePly)?.scrollIntoView?.({
      behavior: 'smooth',
      block: 'nearest',
    });
  }, [activePly]);

  const groupedTimeline = useMemo(() => {
    const filtered = digest.moves.filter((m) => {
      if (timelineFilter === 'commented') return noteByPly.has(m.ply);
      if (timelineFilter === 'critical') return CRITICAL_CATS.has(m.category);
      return true;
    });

    const groups: Array<{ phase: GamePhase; moves: CompactMoveDigest[] }> = [];
    for (const move of filtered) {
      const last = groups[groups.length - 1];
      if (!last || last.phase !== move.phase) {
        groups.push({ phase: move.phase, moves: [move] });
      } else {
        last.moves.push(move);
      }
    }
    return groups;
  }, [digest.moves, noteByPly, timelineFilter]);

  return (
    <div data-testid="ai-section-moves" className="space-y-2.5">
      <div className="flex items-center justify-end gap-1">
        {(['all', 'commented', 'critical'] as const).map((f) => (
          <button
            key={f}
            type="button"
            onClick={() => setTimelineFilter(f)}
            className={`px-2.5 py-0.5 rounded-full text-[10px] font-semibold cursor-pointer ${
              timelineFilter === f
                ? 'bg-emerald-600 text-white'
                : 'bg-stone-200/70 dark:bg-stone-800 text-stone-600 dark:text-stone-300'
            }`}
          >
            {t.review.aiReport.moveFilters[f]}
          </button>
        ))}
      </div>

      {groupedTimeline.map((group, gIdx) => (
        <div key={`${group.phase}-${gIdx}`} className="space-y-1.5">
          <div className="text-[10px] font-bold uppercase tracking-wider text-stone-500 dark:text-stone-400 px-1">
            {t.review.phases[group.phase]}
          </div>
          <div className="space-y-1.5">
            {group.moves.map((m) => {
              const note = noteByPly.get(m.ply);
              const rm = reviewedByPly.get(m.ply);
              const localFallback = rm ? buildLocalExplanation(rm, locale, opening) : '';
              const isActive = activePly === m.ply;
              const visual = CATEGORY_VISUALS[m.category];
              return (
                <div
                  key={m.ply}
                  ref={(el) => {
                    if (el) {
                      timelineRowRefs.current.set(m.ply, el);
                    } else {
                      timelineRowRefs.current.delete(m.ply);
                    }
                  }}
                  data-testid={`ai-timeline-ply-${m.ply}`}
                  className={`rounded-xl border px-2.5 py-2 transition ${
                    isActive
                      ? 'border-emerald-500 bg-emerald-500/10'
                      : 'border-stone-200/80 dark:border-stone-800/80 bg-stone-50/50 dark:bg-stone-900/40'
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <button
                      type="button"
                      onClick={() => onJumpToPly(m.ply)}
                      className="inline-flex items-center gap-1.5 font-mono font-bold text-[11px] hover:text-emerald-500 cursor-pointer"
                    >
                      <span className={`w-2 h-2 rounded-full shrink-0 ${visual.bgClass}`} />
                      <span>{m.label}</span>
                      <span className="text-[10px] font-sans font-semibold text-stone-500 dark:text-stone-400">
                        {t.review.categories[m.category]}
                      </span>
                    </button>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <span className="font-mono text-[10px] text-stone-500 dark:text-stone-400">
                        {m.evalBefore}→{m.evalAfter}
                      </span>
                      {!note && !readOnlyShared && aiConfigured && (
                        <button
                          type="button"
                          disabled={explainingPly === m.ply}
                          onClick={() => void onExplainRoutineMove(m)}
                          className="text-[10px] px-1.5 py-0.5 rounded border border-emerald-500/35 text-emerald-600 dark:text-emerald-300 hover:bg-emerald-500/10 disabled:opacity-50 cursor-pointer"
                        >
                          {explainingPly === m.ply
                            ? t.review.aiReport.explainingMove
                            : t.review.aiReport.explainMoveContextBtn}
                        </button>
                      )}
                    </div>
                  </div>
                  {note ? (
                    <div className="mt-1 space-y-0.5 text-[11px] leading-snug">
                      <AiFormattedText
                        text={note.contextNote}
                        className="text-stone-800 dark:text-stone-100"
                      />
                      {note.connectionToGame && (
                        <AiFormattedText
                          text={`↳ ${note.connectionToGame}`}
                          className="text-[10.5px] text-stone-600 dark:text-stone-400"
                        />
                      )}
                    </div>
                  ) : (
                    localFallback && (
                      <p className="mt-1 text-[10px] text-stone-500 dark:text-stone-400 leading-snug">
                        {localFallback}
                      </p>
                    )
                  )}
                </div>
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
