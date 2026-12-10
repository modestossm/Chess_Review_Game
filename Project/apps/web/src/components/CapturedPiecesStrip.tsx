import { CHESS_PIECE_VALUES, type Color, type PieceType } from '@chess/chess-core';
import { useI18n } from '../i18n/I18nContext';

interface CapturedPiecesStripProps {
  capturedPieces: PieceType[];
  capturedColor: Color;
  materialAdvantage: number;
  color: Color;
  compact?: boolean;
}

const CAPTURED_DISPLAY_ORDER: readonly PieceType[] = ['p', 'b', 'n', 'r', 'q'];

function MiniPieceSilhouette({
  type,
  capturedColor,
  compact,
}: {
  type: Exclude<PieceType, 'k'>;
  capturedColor: Color;
  compact: boolean;
}) {
  const toneClasses =
    capturedColor === 'w'
      ? 'fill-[#f2efe9] stroke-[#272420]'
      : 'fill-[#282623] stroke-[#181614] dark:stroke-[#9a9488]';

  const sizeClass = compact ? 'w-3.5 h-3.5' : 'w-3.5 h-3.5 sm:w-4 sm:h-4';

  return (
    <svg
      viewBox="0 0 24 24"
      aria-hidden="true"
      className={`${sizeClass} shrink-0 overflow-visible ${toneClasses}`}
      strokeWidth={1.35}
      strokeLinejoin="round"
      strokeLinecap="round"
    >
      {type === 'p' && (
        <path d="M12 4.2a2.7 2.7 0 1 1 0 5.4a2.7 2.7 0 0 1 0-5.4Zm-2.5 6.4h5l-.8 1.5c.8 1.9 1.6 3.5 2.7 4.9H7.6c1.1-1.4 1.9-3 2.7-4.9l-.8-1.5ZM6.5 18.2h11v2.1h-11z" />
      )}
      {type === 'b' && (
        <g>
          <path d="M12 3a1.4 1.4 0 1 1 0 2.8A1.4 1.4 0 0 1 12 3Zm0 3.3c2.5 1.8 3.6 4.4 2.7 7.1l.8 1.5H8.5l.8-1.5c-.9-2.7.2-5.3 2.7-7.1ZM6.4 16.7h11.2v2.9H6.4z" />
          <path d="M10.4 10.6l3.2-2.2" fill="none" />
        </g>
      )}
      {type === 'n' && (
        <path d="M15.8 17.1H7.4l.7-3.4c.4-1.5 1.4-2.5 2.4-3.3l-2.3.5-.9-1.4 2-2.9L9 4.5l2.2 1.3c2.6.2 4.9 2.4 5 5.6 0 2.1-.5 3.9-.4 5.7ZM6.3 18.3h11.4v2H6.3z" />
      )}
      {type === 'r' && (
        <path d="M7.2 4.5h2.2v1.8h1.5V4.5h2.2v1.8h1.5V4.5h2.2v3.6l-1.3 1.2v6.6l1.1 1.4H7.4l1.1-1.4V9.3L7.2 8.1V4.5ZM6.2 18.2h11.6v2.1H6.2z" />
      )}
      {type === 'q' && (
        <g>
          <circle cx="5.2" cy="6.6" r="1.1" />
          <circle cx="8.6" cy="5" r="1.1" />
          <circle cx="12" cy="4.4" r="1.1" />
          <circle cx="15.4" cy="5" r="1.1" />
          <circle cx="18.8" cy="6.6" r="1.1" />
          <path d="M5.6 8.2L8.4 13l1-6.2L12 12.6l2.6-5.8 1 6.2 2.8-4.8-1.4 8.5H7L5.6 8.2ZM6.6 17.9h10.8v2.2H6.6z" />
        </g>
      )}
    </svg>
  );
}

/**
 * Renders captured opponent pieces as overlapping monochrome silhouettes ordered P -> B -> N -> R -> Q,
 * matching the Chess.com capture bar style alongside the net material advantage badge.
 */
export function CapturedPiecesStrip({
  capturedPieces,
  capturedColor,
  materialAdvantage,
  color,
  compact = false,
}: CapturedPiecesStripProps) {
  const { t } = useI18n();

  const groupedCaptures = CAPTURED_DISPLAY_ORDER.map((type) => ({
    type: type as Exclude<PieceType, 'k'>,
    count: capturedPieces.filter((piece) => piece === type).length,
    value: CHESS_PIECE_VALUES[type],
  })).filter((entry) => entry.count > 0);

  return (
    <div
      data-testid={`captured-pieces-${color}`}
      className="flex items-center gap-1 min-w-0 overflow-hidden"
    >
      {groupedCaptures.map(({ type, count, value }) => (
        <div
          key={type}
          title={`+${value * count}`}
          className="inline-flex items-center shrink-0"
        >
          {Array.from({ length: count }, (_, idx) => (
            <span key={idx} className={idx > 0 ? '-ml-[6px]' : undefined}>
              <MiniPieceSilhouette type={type} capturedColor={capturedColor} compact={compact} />
            </span>
          ))}
        </div>
      ))}
      {materialAdvantage > 0 && (
        <span
          data-testid={`material-advantage-${color}`}
          title={t.play.materialRuleTooltip}
          className="inline-flex items-center px-1 py-0.5 rounded bg-stone-200/80 dark:bg-stone-800/80 border border-stone-300 dark:border-stone-700 text-[10px] sm:text-[11px] font-mono font-bold leading-none text-stone-700 dark:text-stone-300 shrink-0 ml-0.5"
        >
          +{materialAdvantage}
        </span>
      )}
    </div>
  );
}
