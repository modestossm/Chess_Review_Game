import type { Color, PieceType } from '@chess/chess-core';
import { usePlayerProfile } from '../contexts/PlayerAvatarContext';
import { useBotPortrait } from '../features/bots/botPortraitStore';
import { getBotAvatarUrl } from '../services/playerAvatar';
import { CapturedPiecesStrip } from './CapturedPiecesStrip';
import { Avatar } from './ui';

export type PlayerAvatarKind = 'human' | 'bot' | 'guest';

interface PlayerBarProps {
  name: string;
  color: Color;
  capturedPieces: PieceType[];
  materialAdvantage: number;
  isActiveTurn: boolean;
  subtitle?: string;
  avatarKind?: PlayerAvatarKind;
  botElo?: number;
}

export function PlayerBar({
  name,
  color,
  capturedPieces,
  materialAdvantage,
  isActiveTurn,
  subtitle,
  avatarKind = 'guest',
  botElo,
}: PlayerBarProps) {
  const { playerAvatarUrl } = usePlayerProfile();
  const botPortraitUrl = useBotPortrait(avatarKind === 'bot' ? botElo : undefined);
  const capturedColor: Color = color === 'w' ? 'b' : 'w';

  const avatarSrc =
    avatarKind === 'bot'
      ? (botPortraitUrl ?? getBotAvatarUrl(botElo))
      : avatarKind === 'human'
        ? playerAvatarUrl
        : null;

  return (
    <div
      className={`h-11 sm:h-12 shrink-0 flex items-center gap-2.5 px-2.5 py-1 rounded-lg border transition-colors ${
        isActiveTurn
          ? 'bg-surface-card border-line-strong border-l-[3px] border-l-emerald-600 dark:border-l-emerald-500'
          : 'bg-surface-subtle/80 border-line-subtle opacity-80'
      }`}
    >
      <Avatar
        name={name}
        src={avatarSrc}
        size="md"
        fallbackPieceColor={color}
        slotTestId={avatarKind === 'human' ? 'player-avatar-slot' : undefined}
        imgTestId={
          avatarKind === 'bot'
            ? 'bot-avatar-img'
            : avatarKind === 'human'
              ? 'player-avatar-img'
              : undefined
        }
      />

      {/* Player identity + stacked captured pieces */}
      <div className="flex-1 min-w-0 flex flex-col justify-center gap-0.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`w-2.5 h-2.5 rounded-[2px] border shrink-0 ${
              color === 'w'
                ? 'bg-stone-100 border-stone-400'
                : 'bg-stone-800 border-stone-600'
            }`}
          />
          <p className="text-xs sm:text-sm font-semibold leading-tight truncate">{name}</p>
          {subtitle && (
            <span className="text-[11px] leading-none text-stone-500 dark:text-stone-400 truncate">
              · {subtitle}
            </span>
          )}
          {isActiveTurn && (
            <span
              aria-hidden="true"
              className="ml-auto w-2 h-2 rounded-full bg-emerald-600 dark:bg-emerald-400 shrink-0"
            />
          )}
        </div>
        <div className="min-h-[16px] flex items-center">
          <CapturedPiecesStrip
            capturedPieces={capturedPieces}
            capturedColor={capturedColor}
            materialAdvantage={materialAdvantage}
            color={color}
          />
        </div>
      </div>
    </div>
  );
}
