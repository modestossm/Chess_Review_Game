import type { Color, GameOverState } from '@chess/chess-core';
import type { BasicGameReview } from '@chess/review-core';
import { Copy, Crown, Handshake, RotateCcw, Sparkles, Swords, X } from 'lucide-react';
import { ReviewStatsCard } from '../../components/ReviewStatsCard';
import { Button, Modal } from '../../components/ui';
import { useI18n } from '../../i18n/I18nContext';
import type { PlayMode } from './PlaySetupCard';

interface GameOverModalProps {
  open: boolean;
  onClose: () => void;
  gameOver: GameOverState;
  mode: PlayMode;
  humanColor: Color;
  reasonLabel: string;
  whiteLabel: string;
  blackLabel: string;
  movesCount: number;
  postGameReview: BasicGameReview | null;
  postGameStatsBusy: boolean;
  postGameStatsProgress: { done: number; total: number };
  pgnCopied: boolean;
  onOpenReview: () => void;
  onPlayAgain: () => void;
  onExportPgn: () => void;
}

export function GameOverModal({
  open,
  onClose,
  gameOver,
  mode,
  humanColor,
  reasonLabel,
  whiteLabel,
  blackLabel,
  movesCount,
  postGameReview,
  postGameStatsBusy,
  postGameStatsProgress,
  pgnCopied,
  onOpenReview,
  onPlayAgain,
  onExportPgn,
}: GameOverModalProps) {
  const { t } = useI18n();
  const isDraw = gameOver.winner === null;
  const isBotLoss = mode === 'bot' && !isDraw && gameOver.winner !== humanColor;

  const heroIconTone = isDraw
    ? 'bg-surface-inset text-stone-700 dark:text-stone-300 border-line-strong'
    : isBotLoss
      ? 'bg-rose-500/10 text-rose-600 dark:text-rose-400 border-rose-500/25'
      : 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 border-emerald-600/25';

  const HeroIcon = isDraw ? Handshake : isBotLoss ? Swords : Crown;

  return (
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      showCloseButton={false}
      bodyClassName="p-0"
      panelClassName=""
    >
      <div data-testid="game-over-card">
        <div className="relative bg-surface-subtle border-b border-line-subtle px-5 py-4">
          <button
            type="button"
            data-testid="close-game-over-modal-btn"
            aria-label={t.play.closeModal}
            onClick={onClose}
            className="absolute top-3.5 right-3.5 w-7 h-7 rounded-lg flex items-center justify-center border border-line-subtle text-stone-500 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100 hover:bg-surface-inset transition cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>

          <div className="flex items-center gap-3 pr-8">
            <div
              className={`w-10 h-10 rounded-lg border flex items-center justify-center shrink-0 ${heroIconTone}`}
            >
              <HeroIcon className="w-5 h-5" />
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="inline-flex items-center px-1.5 py-0.5 rounded-md bg-surface-inset text-stone-700 dark:text-stone-300 text-[10px] font-semibold uppercase tracking-wider">
                  {reasonLabel}
                </span>
                <span className="text-xs font-mono font-semibold tabular-nums text-stone-500 dark:text-stone-400">
                  {gameOver.result === '1/2-1/2' ? '½ - ½' : gameOver.result}
                </span>
              </div>
              <h3 className="text-base sm:text-lg font-semibold tracking-tight mt-0.5 truncate">
                {gameOver.winner === 'w'
                  ? t.play.winnerWhite
                  : gameOver.winner === 'b'
                    ? t.play.winnerBlack
                    : t.play.draw}
              </h3>
            </div>
          </div>
        </div>

        <div className="p-4 space-y-3">
          {postGameStatsBusy && !postGameReview && (
            <div
              data-testid="post-game-stats-loading"
              className="rounded-lg border border-line-subtle bg-surface-subtle p-3 space-y-2"
            >
              <div className="flex items-center justify-between text-xs font-medium text-stone-600 dark:text-stone-300">
                <span>{t.review.calculatingStats}</span>
                <span className="font-mono font-semibold tabular-nums">
                  {postGameStatsProgress.done}/{postGameStatsProgress.total}
                </span>
              </div>
              <div className="w-full h-1.5 rounded-full bg-surface-inset overflow-hidden">
                <div
                  className="h-full bg-emerald-600 dark:bg-emerald-500 transition-all duration-150"
                  style={{
                    width: `${
                      postGameStatsProgress.total > 0
                        ? Math.round(
                            (postGameStatsProgress.done / postGameStatsProgress.total) * 100,
                          )
                        : 0
                    }%`,
                  }}
                />
              </div>
            </div>
          )}

          {postGameReview && (
            <ReviewStatsCard
              review={postGameReview}
              variant="modal"
              whiteLabel={whiteLabel}
              blackLabel={blackLabel}
            />
          )}

          <div className="space-y-2 pt-0.5">
            <Button
              variant="primary"
              size="md"
              data-testid="review-finished-game-btn"
              onClick={onOpenReview}
              disabled={movesCount === 0}
              className="w-full py-2.5"
            >
              <Sparkles className="w-4 h-4 shrink-0" />
              {t.play.reviewGame}
            </Button>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="secondary"
                data-testid="play-again-btn"
                onClick={onPlayAgain}
                className="w-full"
              >
                <RotateCcw className="w-3.5 h-3.5 shrink-0" />
                {t.play.playAgain}
              </Button>
              <Button
                variant="secondary"
                disabled={movesCount === 0}
                onClick={onExportPgn}
                className="w-full"
              >
                <Copy className="w-3.5 h-3.5 shrink-0" />
                {pgnCopied ? t.play.pgnCopied : t.play.exportPgn}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </Modal>
  );
}
