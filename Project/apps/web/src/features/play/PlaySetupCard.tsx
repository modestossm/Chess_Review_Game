import { INITIAL_FEN } from '@chess/chess-core';
import { BOT_PROFILES, type BotProfile } from '@chess/engine-adapter';
import { Play, RefreshCw, Volume2, VolumeX } from 'lucide-react';
import { ChessBoard } from '../../components/ChessBoard';
import { Button, Card, SegmentedControl } from '../../components/ui';
import type { PieceStyle } from '../../contexts/PieceStyleContext';
import { useI18n } from '../../i18n/I18nContext';

export type PlayMode = 'bot' | 'pass-and-play';
export type ColorChoice = 'w' | 'b' | 'random';

interface PlaySetupCardProps {
  mode: PlayMode;
  onModeChange: (mode: PlayMode) => void;
  selectedBotId: string;
  onSelectBotId: (id: string) => void;
  activeProfile: BotProfile;
  colorChoice: ColorChoice;
  onColorChoiceChange: (choice: ColorChoice) => void;
  autoFlip: boolean;
  onAutoFlipChange: (next: boolean) => void;
  manualFlip: boolean;
  onToggleManualFlip: () => void;
  soundEnabled: boolean;
  onToggleSound: () => void;
  pieceStyle: PieceStyle;
  onPieceStyleChange: (next: PieceStyle) => void;
  onStartGame: () => void;
}

export function PlaySetupCard({
  mode,
  onModeChange,
  selectedBotId,
  onSelectBotId,
  activeProfile,
  colorChoice,
  onColorChoiceChange,
  autoFlip,
  onAutoFlipChange,
  manualFlip,
  onToggleManualFlip,
  soundEnabled,
  onToggleSound,
  pieceStyle,
  onPieceStyleChange,
  onStartGame,
}: PlaySetupCardProps) {
  const { t } = useI18n();
  const previewFlipped = mode === 'bot' ? colorChoice === 'b' : manualFlip;

  const tierLabel = (tierKey: BotProfile['tierKey']) => {
    switch (tierKey) {
      case 'beginner':
        return t.play.botTierBeginner;
      case 'casual':
        return t.play.botTierCasual;
      case 'club':
        return t.play.botTierClub;
      case 'advanced':
        return t.play.botTierAdvanced;
      case 'master':
        return t.play.botTierMaster;
      case 'grandmaster':
        return t.play.botTierGrandmaster;
    }
  };

  return (
    <div className="h-full min-h-0 px-2 sm:px-0 flex flex-col md:grid md:grid-cols-[minmax(0,min(640px,calc(100dvh-140px)))_minmax(320px,420px)] lg:grid-cols-[minmax(0,min(760px,calc(100dvh-140px)))_minmax(360px,440px)] gap-3 md:gap-6 items-center justify-start md:justify-center overflow-y-auto md:overflow-hidden py-1">
      <div className="w-full max-w-[min(56vw,190px)] sm:max-w-[min(56vw,250px)] md:max-w-none shrink-0 pointer-events-none select-none">
        <ChessBoard
          fen={INITIAL_FEN}
          flipped={previewFlipped}
          interactive={false}
          allowedColor="w"
          onMove={() => {}}
          promotionPromptLabel={t.play.choosePromotion}
        />
      </div>

      <Card
        testId="play-setup-card"
        className="w-full max-w-md md:max-w-none p-3.5 sm:p-5 space-y-3.5"
      >
        <div className="flex items-center justify-between gap-2">
          <div>
            <p className="text-[11px] font-semibold uppercase tracking-wider text-emerald-700 dark:text-emerald-400">
              {t.play.setupTitle}
            </p>
            <h2 className="text-sm sm:text-base font-semibold text-stone-900 dark:text-stone-100">
              {t.play.modeTitle}
            </h2>
          </div>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={onToggleSound}
              title={soundEnabled ? t.sound.on : t.sound.off}
              className="p-1.5 rounded-lg border border-line-strong bg-surface-subtle hover:bg-surface-inset transition-colors cursor-pointer"
            >
              {soundEnabled ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
            </button>
            <button
              type="button"
              onClick={onToggleManualFlip}
              title={t.play.flipBoard}
              className="p-1.5 rounded-lg border border-line-strong bg-surface-subtle hover:bg-surface-inset transition-colors cursor-pointer"
            >
              <RefreshCw className="w-4 h-4" />
            </button>
          </div>
        </div>

        <SegmentedControl
          fullWidth
          accent="emerald"
          value={mode}
          onChange={onModeChange}
          options={[
            { value: 'bot', label: t.play.vsBot, testId: 'mode-bot' },
            {
              value: 'pass-and-play',
              testId: 'mode-pass-and-play',
              label: (
                <>
                  <span className="sm:hidden">{t.play.passAndPlayShort}</span>
                  <span className="hidden sm:inline">{t.play.passAndPlay}</span>
                </>
              ),
            },
          ]}
        />

        {mode === 'bot' ? (
          <div className="space-y-2.5">
            <div>
              <div className="flex items-center justify-between text-xs mb-1">
                <span className="font-medium text-stone-600 dark:text-stone-300">
                  {t.play.botElo}
                </span>
                <span className="font-semibold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {activeProfile.elo} Elo · {tierLabel(activeProfile.tierKey)}
                </span>
              </div>
              <select
                aria-label={t.play.botElo}
                data-testid="bot-elo-select"
                value={selectedBotId}
                onChange={(e) => onSelectBotId(e.target.value)}
                className="w-full rounded-lg border border-line-strong bg-surface-subtle px-2.5 py-2 text-xs sm:text-sm"
              >
                {BOT_PROFILES.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.elo} Elo — {tierLabel(p.tierKey)}
                  </option>
                ))}
              </select>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-stone-600 dark:text-stone-300 shrink-0">
                {t.play.yourColor}
              </span>
              <SegmentedControl
                size="xs"
                fullWidth
                value={colorChoice}
                onChange={onColorChoiceChange}
                options={[
                  { value: 'w', label: t.play.colorWhite },
                  { value: 'b', label: t.play.colorBlack },
                  { value: 'random', label: t.play.colorRandom },
                ]}
                className="flex-1"
              />
            </div>
          </div>
        ) : (
          <label className="flex items-center gap-2 text-xs sm:text-sm cursor-pointer py-1">
            <input
              type="checkbox"
              checked={autoFlip}
              onChange={(e) => onAutoFlipChange(e.target.checked)}
              className="rounded accent-emerald-600"
            />
            <span>{t.play.autoFlip}</span>
          </label>
        )}

        <div className="pt-2.5 border-t border-line-subtle flex items-center justify-between gap-2">
          <span className="text-xs font-medium text-stone-600 dark:text-stone-300 shrink-0">
            {t.pieceStyle.label}
          </span>
          <SegmentedControl
            size="xs"
            fullWidth
            value={pieceStyle}
            onChange={onPieceStyleChange}
            options={(['modern', 'classic', 'sculpted'] as const).map((styleOption) => ({
              value: styleOption,
              label: t.pieceStyle[styleOption],
              testId: `piece-style-${styleOption}`,
            }))}
            className="flex-1"
          />
        </div>

        <Button
          variant="primary"
          size="md"
          data-testid="new-game-btn"
          onClick={onStartGame}
          className="w-full py-2.5"
        >
          <Play className="w-4 h-4" />
          {t.play.startGame}
        </Button>
      </Card>
    </div>
  );
}
