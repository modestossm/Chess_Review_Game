import type { Color, PieceType } from '@chess/chess-core';
import { usePlayerAvatar } from '../contexts/PlayerAvatarContext';
import { getBotAvatarUrl } from '../services/playerAvatar';
import { CapturedPiecesStrip } from './CapturedPiecesStrip';
import { ChessPieceSvg } from './ChessPieces';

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
  const { playerAvatarUrl } = usePlayerAvatar();
  const capturedColor: Color = color === 'w' ? 'b' : 'w';

  return (
    <div
      className={`h-11 sm:h-12 shrink-0 flex items-center gap-2.5 px-2.5 py-1 rounded-lg border transition-colors ${
        isActiveTurn
          ? 'bg-white dark:bg-[#252320] border-stone-300 dark:border-stone-700 border-l-[3px] border-l-emerald-500 shadow-sm'
          : 'bg-stone-100/60 dark:bg-stone-900/60 border-stone-300/70 dark:border-stone-800/80 opacity-85'
      }`}
    >
      {/* Square player / bot avatar slot (read-only during match; edit in Profile) */}
      <div className="relative w-9 h-9 sm:w-10 sm:h-10 shrink-0">
        {avatarKind === 'bot' ? (
          <img
            src={getBotAvatarUrl(botElo)}
            alt={name}
            data-testid="bot-avatar-img"
            className="w-full h-full object-cover rounded-md border border-stone-300/70 dark:border-stone-700 bg-[#262522]"
          />
        ) : avatarKind === 'human' ? (
          <div
            data-testid="player-avatar-slot"
            className="w-full h-full rounded-md overflow-hidden border border-stone-300 dark:border-stone-700 bg-stone-200 dark:bg-[#2f2e2b] flex items-center justify-center"
          >
            {playerAvatarUrl ? (
              <img
                src={playerAvatarUrl}
                alt={name}
                data-testid="player-avatar-img"
                className="w-full h-full object-cover"
              />
            ) : (
              <div className="w-6 h-6 sm:w-7 sm:h-7">
                <ChessPieceSvg type="p" color={color} />
              </div>
            )}
          </div>
        ) : (
          <div className="w-full h-full rounded-md border border-stone-300 dark:border-stone-700 bg-stone-200 dark:bg-[#2f2e2b] flex items-center justify-center">
            <div className="w-6 h-6 sm:w-7 sm:h-7">
              <ChessPieceSvg type="p" color={color} />
            </div>
          </div>
        )}
      </div>

      {/* Player identity + stacked captured pieces */}
      <div className="flex-1 min-w-0 flex flex-col justify-center gap-0.5">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className={`w-2.5 h-2.5 rounded-xs border shrink-0 ${
              color === 'w'
                ? 'bg-stone-100 border-stone-400'
                : 'bg-stone-800 border-stone-600'
            }`}
          />
          <p className="text-xs sm:text-sm font-bold leading-tight truncate">{name}</p>
          {subtitle && (
            <span className="text-[11px] leading-none text-stone-500 dark:text-stone-400 truncate">
              · {subtitle}
            </span>
          )}
          {isActiveTurn && (
            <span
              aria-hidden="true"
              className="ml-auto w-2 h-2 rounded-full bg-emerald-500 shadow-[0_0_6px_rgba(16,185,129,0.75)] shrink-0"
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
