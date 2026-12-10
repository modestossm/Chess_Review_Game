import { useRef } from 'react';
import type { Color, PieceType } from '@chess/chess-core';
import { Camera, X } from 'lucide-react';
import { usePlayerAvatar } from '../contexts/PlayerAvatarContext';
import { useI18n } from '../i18n/I18nContext';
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
  const { t } = useI18n();
  const { playerAvatarUrl, setPlayerAvatarFromFile, clearPlayerAvatar } = usePlayerAvatar();
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const capturedColor: Color = color === 'w' ? 'b' : 'w';

  return (
    <div
      className={`h-11 sm:h-12 shrink-0 flex items-center gap-2.5 px-2 py-1 rounded-lg border transition ${
        isActiveTurn
          ? 'bg-emerald-500/10 border-emerald-500/50'
          : 'bg-stone-100/70 dark:bg-stone-900/70 border-stone-300 dark:border-stone-800'
      }`}
    >
      {/* Square player / bot avatar slot */}
      <div className="relative w-9 h-9 sm:w-10 sm:h-10 shrink-0">
        {avatarKind === 'bot' ? (
          <img
            src={getBotAvatarUrl(botElo)}
            alt={name}
            data-testid="bot-avatar-img"
            className="w-full h-full object-cover rounded-md border border-stone-300/70 dark:border-stone-700 bg-[#262522]"
          />
        ) : avatarKind === 'human' ? (
          <div data-testid="player-avatar-slot" className="relative w-full h-full">
            <button
              type="button"
              onClick={() => fileInputRef.current?.click()}
              title={t.play.uploadAvatarTooltip}
              aria-label={t.play.uploadAvatarTooltip}
              className="group relative w-full h-full rounded-md overflow-hidden border border-stone-300 dark:border-stone-700 bg-stone-200 dark:bg-[#2f2e2b] flex items-center justify-center cursor-pointer focus:outline-none focus:ring-2 focus:ring-emerald-500/60"
            >
              {playerAvatarUrl ? (
                <img
                  src={playerAvatarUrl}
                  alt={name}
                  data-testid="player-avatar-img"
                  className="w-full h-full object-cover"
                />
              ) : (
                <>
                  <div className="w-6 h-6 sm:w-7 sm:h-7">
                    <ChessPieceSvg type="p" color={color} />
                  </div>
                  <span className="absolute bottom-0.5 right-0.5 w-3.5 h-3.5 rounded-sm bg-stone-900/75 text-white flex items-center justify-center">
                    <Camera className="w-2.5 h-2.5" />
                  </span>
                </>
              )}
              <span className="absolute inset-0 bg-black/45 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center">
                <Camera className="w-3.5 h-3.5 text-white" />
              </span>
            </button>
            <input
              ref={fileInputRef}
              type="file"
              accept="image/*"
              data-testid="player-avatar-input"
              className="hidden"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (file) {
                  void setPlayerAvatarFromFile(file);
                }
                e.target.value = '';
              }}
            />
            {playerAvatarUrl && (
              <button
                type="button"
                data-testid="clear-player-avatar-btn"
                aria-label={t.play.removeAvatarTooltip}
                title={t.play.removeAvatarTooltip}
                onClick={(e) => {
                  e.stopPropagation();
                  clearPlayerAvatar();
                }}
                className="absolute -top-1 -right-1 w-4 h-4 rounded-full bg-stone-900/90 text-white border border-stone-600 flex items-center justify-center hover:bg-rose-600 cursor-pointer shadow-xs"
              >
                <X className="w-2.5 h-2.5" />
              </button>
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
