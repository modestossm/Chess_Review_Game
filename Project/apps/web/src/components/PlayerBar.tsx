import { CHESS_PIECE_VALUES, type Color, type PieceType } from '@chess/chess-core';
import { useI18n } from '../i18n/I18nContext';
import { ChessPieceSvg } from './ChessPieces';

interface PlayerBarProps {
  name: string;
  color: Color;
  capturedPieces: PieceType[];
  materialAdvantage: number;
  isActiveTurn: boolean;
  subtitle?: string;
}

const CAPTURED_DISPLAY_ORDER: readonly PieceType[] = ['q', 'r', 'b', 'n', 'p'];

export function PlayerBar({
  name,
  color,
  capturedPieces,
  materialAdvantage,
  isActiveTurn,
  subtitle,
}: PlayerBarProps) {
  const { t } = useI18n();
  const capturedColor: Color = color === 'w' ? 'b' : 'w';

  const groupedCaptures = CAPTURED_DISPLAY_ORDER.map((type) => ({
    type,
    count: capturedPieces.filter((piece) => piece === type).length,
    value: CHESS_PIECE_VALUES[type],
  })).filter((entry) => entry.count > 0);

  return (
    <div
      className={`h-8 sm:h-9 shrink-0 flex items-center justify-between gap-2 px-2.5 sm:px-3 rounded-lg border transition ${
        isActiveTurn
          ? 'bg-emerald-500/10 border-emerald-500/50'
          : 'bg-stone-100/70 dark:bg-stone-900/70 border-stone-300 dark:border-stone-800'
      }`}
    >
      <div className="flex items-center gap-2 min-w-0">
        <span
          className={`w-3 h-3 rounded-sm border shrink-0 ${
            color === 'w'
              ? 'bg-stone-100 border-stone-400'
              : 'bg-stone-800 border-stone-600'
          }`}
        />
        <div className="flex items-center gap-1.5 min-w-0">
          <p className="text-xs sm:text-sm font-semibold leading-none truncate">{name}</p>
          {subtitle && (
            <span className="text-[11px] leading-none text-stone-500 dark:text-stone-400 truncate">
              · {subtitle}
            </span>
          )}
        </div>
      </div>

      <div
        data-testid={`captured-pieces-${color}`}
        className="flex items-center gap-1 shrink-0 overflow-hidden"
      >
        {groupedCaptures.map(({ type, count, value }) => (
          <div
            key={type}
            title={`+${value * count}`}
            className="inline-flex items-center gap-0.5 rounded bg-stone-200/85 dark:bg-stone-700/80 px-1 py-0.5"
          >
            <div className="w-3.5 h-3.5 sm:w-4 sm:h-4">
              <ChessPieceSvg type={type} color={capturedColor} />
            </div>
            {count > 1 && (
              <span className="text-[10px] font-mono font-bold leading-none text-stone-700 dark:text-stone-200">
                ×{count}
              </span>
            )}
          </div>
        ))}
        {materialAdvantage > 0 && (
          <span
            data-testid={`material-advantage-${color}`}
            title={t.play.materialRuleTooltip}
            className="inline-flex items-center px-1.5 py-0.5 rounded bg-emerald-600/15 dark:bg-emerald-500/20 border border-emerald-500/40 text-[11px] font-mono font-bold leading-none text-emerald-700 dark:text-emerald-300 ml-0.5"
          >
            +{materialAdvantage}
          </span>
        )}
      </div>
    </div>
  );
}
