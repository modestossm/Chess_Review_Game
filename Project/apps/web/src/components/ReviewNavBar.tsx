import type { Color, PieceType } from '@chess/chess-core';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { CapturedPiecesStrip } from './CapturedPiecesStrip';

export interface ReviewNavPlayer {
  name: string;
  color: Color;
  capturedPieces: PieceType[];
  materialAdvantage: number;
  isActiveTurn: boolean;
  avatarUrl?: string | null;
}

interface ReviewNavBarProps {
  leftPlayer: ReviewNavPlayer;
  rightPlayer: ReviewNavPlayer;
  currentPly: number;
  totalPlies: number;
  inRetryMode?: boolean;
  canGoBackward?: boolean;
  canGoForward?: boolean;
  isFiltered?: boolean;
  onFirst: () => void;
  onPrev: () => void;
  onNext: () => void;
  onLast: () => void;
}

function getPlayerInitial(name: string): string {
  const match = name.trim().match(/[A-Za-z0-9À-ÿ]/);
  return match ? match[0].toUpperCase() : '?';
}

function PlayerPill({
  player,
  align,
}: {
  player: ReviewNavPlayer;
  align: 'left' | 'right';
}) {
  const capturedColor: Color = player.color === 'w' ? 'b' : 'w';
  const initial = getPlayerInitial(player.name);

  const identityBlock = (
    <div
      className={`flex items-center gap-2 min-w-0 ${
        align === 'right' ? 'flex-row-reverse text-right' : ''
      }`}
    >
      {player.avatarUrl ? (
        <img
          src={player.avatarUrl}
          alt={player.name}
          className="w-7 h-7 rounded-lg object-cover border border-stone-300/70 dark:border-white/10 shrink-0 bg-[#262522]"
        />
      ) : (
        <span className="w-7 h-7 rounded-lg bg-stone-200 dark:bg-[#2f2e2b] border border-stone-300/70 dark:border-white/5 flex items-center justify-center text-xs font-bold text-stone-700 dark:text-stone-300 shrink-0">
          {initial}
        </span>
      )}
      <span className="text-[13px] font-bold text-stone-900 dark:text-stone-100 truncate">
        {player.name}
      </span>
    </div>
  );

  const capturesBlock = (
    <div className="shrink-0">
      <CapturedPiecesStrip
        compact
        capturedPieces={player.capturedPieces}
        capturedColor={capturedColor}
        materialAdvantage={player.materialAdvantage}
        color={player.color}
      />
    </div>
  );

  return (
    <div
      className={`hidden lg:flex flex-1 min-w-0 h-10 items-center justify-between gap-2 px-2 rounded-2xl border transition bg-white dark:bg-[#232220] ${
        player.isActiveTurn
          ? 'border-emerald-500/60 dark:border-emerald-500/50'
          : 'border-stone-300 dark:border-[#33312d]'
      }`}
    >
      {align === 'left' ? (
        <>
          {identityBlock}
          {capturesBlock}
        </>
      ) : (
        <>
          {capturesBlock}
          {identityBlock}
        </>
      )}
    </div>
  );
}

const navCircleButtonClass =
  'w-8 h-8 sm:w-9 sm:h-9 rounded-full flex items-center justify-center border border-stone-300 dark:border-[#383632] bg-white dark:bg-[#232220] text-stone-800 dark:text-stone-100 hover:bg-stone-100 dark:hover:bg-[#2e2d29] active:scale-95 disabled:opacity-35 disabled:cursor-not-allowed transition cursor-pointer';

export function ReviewNavBar({
  leftPlayer,
  rightPlayer,
  currentPly,
  totalPlies,
  inRetryMode = false,
  canGoBackward,
  canGoForward,
  isFiltered = false,
  onFirst,
  onPrev,
  onNext,
  onLast,
}: ReviewNavBarProps) {
  const disableBackward =
    !inRetryMode && (canGoBackward !== undefined ? !canGoBackward : currentPly <= 0);
  const disableForward =
    !inRetryMode && (canGoForward !== undefined ? !canGoForward : currentPly >= totalPlies);

  return (
    <div
      data-testid="review-step-controls"
      className="shrink-0 w-full flex items-center justify-center gap-1.5 sm:gap-2"
    >
      <PlayerPill player={leftPlayer} align="left" />

      <div className="flex items-center justify-center gap-1.5 shrink-0">
        <button
          type="button"
          data-testid="first-ply-btn"
          onClick={onFirst}
          disabled={disableBackward}
          className={navCircleButtonClass}
        >
          <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true">
            <rect x="2" y="3.5" width="1.8" height="9" rx="0.6" />
            <path d="M9.2 3.8L4.8 8l4.4 4.2V3.8z" />
            <path d="M13.8 3.8L9.4 8l4.4 4.2V3.8z" />
          </svg>
        </button>

        <button
          type="button"
          data-testid="prev-ply-btn"
          onClick={onPrev}
          disabled={disableBackward}
          className={navCircleButtonClass}
        >
          <ChevronLeft className="w-4 h-4 stroke-[2.5]" />
        </button>

        <span
          data-testid="review-ply-counter"
          className={`min-w-[44px] text-center font-mono text-sm font-bold tabular-nums select-none px-0.5 ${
            isFiltered
              ? 'text-emerald-600 dark:text-emerald-400'
              : 'text-stone-900 dark:text-stone-50'
          }`}
        >
          {currentPly}/{totalPlies}
        </span>

        <button
          type="button"
          data-testid="next-ply-btn"
          onClick={onNext}
          disabled={disableForward}
          className={navCircleButtonClass}
        >
          <ChevronRight className="w-4 h-4 stroke-[2.5]" />
        </button>

        <button
          type="button"
          data-testid="last-ply-btn"
          onClick={onLast}
          disabled={disableForward}
          className={navCircleButtonClass}
        >
          <svg viewBox="0 0 16 16" className="w-3.5 h-3.5" fill="currentColor" aria-hidden="true">
            <path d="M2.2 3.8L6.6 8l-4.4 4.2V3.8z" />
            <path d="M6.8 3.8L11.2 8l-4.4 4.2V3.8z" />
            <rect x="12.2" y="3.5" width="1.8" height="9" rx="0.6" />
          </svg>
        </button>
      </div>

      <PlayerPill player={rightPlayer} align="right" />
    </div>
  );
}
