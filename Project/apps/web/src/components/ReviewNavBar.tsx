import type { Color, PieceType } from '@chess/chess-core';
import { CapturedPiecesStrip } from './CapturedPiecesStrip';
import { Avatar, StepNavButtons } from './ui';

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

function PlayerPill({
  player,
  align,
}: {
  player: ReviewNavPlayer;
  align: 'left' | 'right';
}) {
  const capturedColor: Color = player.color === 'w' ? 'b' : 'w';

  const identityBlock = (
    <div
      className={`flex items-center gap-2 min-w-0 ${
        align === 'right' ? 'flex-row-reverse text-right' : ''
      }`}
    >
      <Avatar name={player.name} src={player.avatarUrl} size="sm" />
      <span
        className={`w-2 h-2 rounded-[2px] border shrink-0 ${
          player.color === 'w'
            ? 'bg-stone-100 border-stone-400'
            : 'bg-stone-800 border-stone-600'
        }`}
      />
      <span className="text-xs font-semibold text-stone-900 dark:text-stone-100 truncate">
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
      className={`hidden lg:flex flex-1 min-w-0 h-9 items-center justify-between gap-2 px-2 rounded-lg border transition-colors bg-surface-card ${
        player.isActiveTurn
          ? 'border-emerald-600/50 dark:border-emerald-500/45'
          : 'border-line-subtle'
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
    <div data-testid="review-step-controls" className="shrink-0 w-full flex flex-col gap-0.5 lg:gap-1">
      {/* Compact mobile player summary strip */}
      <div className="flex lg:hidden items-center justify-between gap-2 text-[11px] leading-tight text-stone-600 dark:text-stone-300 px-0.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`w-2 h-2 rounded-[2px] border shrink-0 ${
              leftPlayer.color === 'w'
                ? 'bg-stone-100 border-stone-400'
                : 'bg-stone-800 border-stone-600'
            }`}
          />
          <span
            className={`truncate ${
              leftPlayer.isActiveTurn
                ? 'font-semibold text-stone-900 dark:text-stone-100'
                : ''
            }`}
          >
            {leftPlayer.name}
          </span>
          {leftPlayer.materialAdvantage > 0 && (
            <span className="font-mono text-[10px] text-stone-500 dark:text-stone-400">
              +{leftPlayer.materialAdvantage}
            </span>
          )}
        </div>
        <div className="flex items-center gap-1.5 min-w-0">
          {rightPlayer.materialAdvantage > 0 && (
            <span className="font-mono text-[10px] text-stone-500 dark:text-stone-400">
              +{rightPlayer.materialAdvantage}
            </span>
          )}
          <span
            className={`truncate ${
              rightPlayer.isActiveTurn
                ? 'font-semibold text-stone-900 dark:text-stone-100'
                : ''
            }`}
          >
            {rightPlayer.name}
          </span>
          <span
            className={`w-2 h-2 rounded-[2px] border shrink-0 ${
              rightPlayer.color === 'w'
                ? 'bg-stone-100 border-stone-400'
                : 'bg-stone-800 border-stone-600'
            }`}
          />
        </div>
      </div>

      <div className="w-full flex items-center justify-center gap-1.5 sm:gap-2">
        <PlayerPill player={leftPlayer} align="left" />

        <StepNavButtons
          current={currentPly}
          total={totalPlies}
          disableBackward={disableBackward}
          disableForward={disableForward}
          isFiltered={isFiltered}
          onFirst={onFirst}
          onPrev={onPrev}
          onNext={onNext}
          onLast={onLast}
        />

        <PlayerPill player={rightPlayer} align="right" />
      </div>
    </div>
  );
}
