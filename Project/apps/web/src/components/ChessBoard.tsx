import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import {
  getBoardPosition,
  getLegalMovesForSquare,
  isPromotionMove,
  type Color,
  type PieceType,
  type Square,
} from '@chess/chess-core';
import { Crown } from 'lucide-react';
import type { MoveCategory } from '@chess/review-core';
import { CategorySymbol } from './CategorySymbol';
import { CATEGORY_VISUALS } from './categoryVisuals';
import { ChessPieceSvg } from './ChessPieces';
import {
  computePieceSlides,
  squareToVisualGrid,
  type PieceSlideOffset,
} from './pieceSlide';

export interface BoardArrow {
  from: Square;
  to: Square;
}

interface ChessBoardProps {
  fen: string;
  flipped?: boolean;
  interactive?: boolean;
  allowedColor?: Color | 'both';
  canPremove?: boolean;
  allowDrawing?: boolean;
  lastMove?: { from: Square; to: Square } | null;
  bestMoveArrow?: BoardArrow | null;
  hintArrow?: BoardArrow | null;
  moveBadge?: { square: Square; category: MoveCategory } | null;
  premove?: BoardArrow | null;
  onPremoveChange?: (premove: BoardArrow | null) => void;
  onMove: (move: { from: Square; to: Square; promotion?: PieceType }) => boolean | void;
  promotionPromptLabel?: string;
}

const FILES = ['a', 'b', 'c', 'd', 'e', 'f', 'g', 'h'] as const;
const RANKS = ['8', '7', '6', '5', '4', '3', '2', '1'] as const;

function BoardArrowSvg({
  from,
  to,
  flipped,
  color,
  strokeWidth,
  headWidth,
  headLength,
  opacity,
  testId,
}: {
  from: Square;
  to: Square;
  flipped: boolean;
  color: string;
  strokeWidth: number;
  headWidth: number;
  headLength: number;
  opacity: number;
  testId?: string;
}) {
  const start = squareToVisualGrid(from, flipped);
  const end = squareToVisualGrid(to, flipped);
  const x1 = start.col * 100 + 50;
  const y1 = start.row * 100 + 50;
  const x2 = end.col * 100 + 50;
  const y2 = end.row * 100 + 50;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const sx = x1 + ux * 12;
  const sy = y1 + uy * 12;
  const tipX = x2 - ux * 6;
  const tipY = y2 - uy * 6;
  const baseX = tipX - ux * headLength;
  const baseY = tipY - uy * headLength;
  const perpX = -uy * headWidth;
  const perpY = ux * headWidth;

  return (
    <g data-testid={testId} opacity={opacity}>
      <line
        x1={sx}
        y1={sy}
        x2={baseX}
        y2={baseY}
        stroke={color}
        strokeWidth={strokeWidth}
        strokeLinecap="round"
      />
      <polygon
        points={`${tipX},${tipY} ${baseX + perpX},${baseY + perpY} ${baseX - perpX},${baseY - perpY}`}
        fill={color}
      />
    </g>
  );
}

export function ChessBoard({
  fen,
  flipped = false,
  interactive = true,
  allowedColor = 'both',
  canPremove = false,
  allowDrawing = false,
  lastMove = null,
  bestMoveArrow = null,
  hintArrow = null,
  moveBadge = null,
  premove = null,
  onPremoveChange,
  onMove,
  promotionPromptLabel = 'Promotion',
}: ChessBoardProps) {
  const boardRef = useRef<HTMLDivElement | null>(null);
  const position = useMemo(() => getBoardPosition(fen), [fen]);
  const isCheckmate = position.gameOver.isOver && position.gameOver.reason === 'checkmate';
  const isDraw = position.gameOver.isOver && position.gameOver.winner === null;

  const { pieceMap, winnerKingSquare } = useMemo(() => {
    const map = new Map<Square, { type: PieceType; color: Color }>();
    let foundWinnerKing: Square | null = null;
    for (const row of position.board) {
      for (const cell of row) {
        if (cell) {
          map.set(cell.square, { type: cell.type, color: cell.color });
          if (
            isCheckmate &&
            cell.type === 'k' &&
            position.gameOver.winner &&
            cell.color === position.gameOver.winner
          ) {
            foundWinnerKing = cell.square;
          }
        }
      }
    }
    return { pieceMap: map, winnerKingSquare: foundWinnerKing };
  }, [isCheckmate, position.board, position.gameOver.winner]);

  const [selectedSquare, setSelectedSquare] = useState<Square | null>(null);
  const [pendingPromotion, setPendingPromotion] = useState<{ from: Square; to: Square } | null>(null);
  const [manualArrows, setManualArrows] = useState<BoardArrow[]>([]);
  const [markedSquares, setMarkedSquares] = useState<Square[]>([]);
  const [rightDragFrom, setRightDragFrom] = useState<Square | null>(null);

  const [dragState, setDragState] = useState<{
    from: Square;
    piece: PieceType;
    color: Color;
    startX: number;
    startY: number;
    x: number;
    y: number;
    moved: boolean;
  } | null>(null);

  const [skipNextSlide, setSkipNextSlide] = useState(false);
  const [animState, setAnimState] = useState<{
    fen: string;
    flipped: boolean;
    seq: number;
    slides: Record<string, PieceSlideOffset>;
  }>(() => ({ fen, flipped, seq: 0, slides: {} }));

  if (animState.fen !== fen || animState.flipped !== flipped) {
    const nextSeq = animState.seq + 1;
    const shouldSkip = skipNextSlide || animState.flipped !== flipped;
    if (skipNextSlide) {
      setSkipNextSlide(false);
    }
    const nextSlides = shouldSkip
      ? {}
      : computePieceSlides(animState.fen, fen, flipped, lastMove, nextSeq);
    setAnimState({
      fen,
      flipped,
      seq: nextSeq,
      slides: nextSlides,
    });
  }

  useEffect(() => {
    setPendingPromotion(null);

    if (!interactive || position.gameOver.isOver) {
      setSelectedSquare(null);
      setDragState(null);
      return;
    }

    setSelectedSquare((prev) => {
      if (!prev) {
        return null;
      }
      const current = pieceMap.get(prev);
      if (!current) {
        return null;
      }
      if (allowedColor === 'both') {
        return current.color === position.turn ? prev : null;
      }
      return current.color === allowedColor ? prev : null;
    });

    setDragState((prev) => {
      if (!prev) {
        return null;
      }
      const current = pieceMap.get(prev.from);
      if (!current || current.type !== prev.piece || current.color !== prev.color) {
        return null;
      }
      if (allowedColor === 'both') {
        return current.color === position.turn ? prev : null;
      }
      return current.color === allowedColor ? prev : null;
    });
  }, [allowedColor, fen, interactive, pieceMap, position.gameOver.isOver, position.turn]);

  const legalTargets = useMemo(() => {
    if (!selectedSquare) {
      return [];
    }
    const pieceAtSelected = pieceMap.get(selectedSquare);
    if (!pieceAtSelected || pieceAtSelected.color !== position.turn) {
      return [];
    }
    return getLegalMovesForSquare(fen, selectedSquare);
  }, [fen, pieceMap, position.turn, selectedSquare]);

  const legalTargetSet = useMemo(() => new Set(legalTargets.map((m) => m.to)), [legalTargets]);

  const isPlayableColor = useCallback(
    (pieceColor: Color) => {
      if (!interactive || position.gameOver.isOver) {
        return false;
      }
      if (allowedColor === 'both') {
        return pieceColor === position.turn;
      }
      return pieceColor === allowedColor;
    },
    [allowedColor, interactive, position.gameOver.isOver, position.turn],
  );

  const getSquareFromClientPoint = useCallback(
    (clientX: number, clientY: number): Square | null => {
      const el = boardRef.current;
      if (!el) {
        return null;
      }
      const rect = el.getBoundingClientRect();
      if (
        clientX < rect.left ||
        clientX > rect.right ||
        clientY < rect.top ||
        clientY > rect.bottom
      ) {
        return null;
      }
      const col = Math.min(7, Math.max(0, Math.floor(((clientX - rect.left) / rect.width) * 8)));
      const row = Math.min(7, Math.max(0, Math.floor(((clientY - rect.top) / rect.height) * 8)));
      const file = flipped ? FILES[7 - col] : FILES[col];
      const rank = flipped ? RANKS[7 - row] : RANKS[row];
      if (!file || !rank) {
        return null;
      }
      return `${file}${rank}` as Square;
    },
    [flipped],
  );

  const tryCommitMove = useCallback(
    (from: Square, to: Square): boolean => {
      if (from === to) {
        return false;
      }
      const movingPiece = pieceMap.get(from);
      if (!movingPiece) {
        return false;
      }

      const isPlayersTurn =
        allowedColor === 'both'
          ? movingPiece.color === position.turn
          : movingPiece.color === allowedColor && position.turn === allowedColor;

      if (!isPlayersTurn) {
        if (canPremove && allowedColor !== 'both' && movingPiece.color === allowedColor) {
          onPremoveChange?.({ from, to });
        }
        setSelectedSquare(null);
        return false;
      }

      const legal = getLegalMovesForSquare(fen, from).some((m) => m.to === to);
      if (!legal) {
        return false;
      }

      if (isPromotionMove(fen, from, to)) {
        setPendingPromotion({ from, to });
        setSelectedSquare(null);
        return false;
      }

      const result = onMove({ from, to });
      setSelectedSquare(null);
      return result !== false;
    },
    [allowedColor, canPremove, fen, onMove, onPremoveChange, pieceMap, position.turn],
  );

  const handlePointerDown = (square: Square, e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button === 2) {
      if (!allowDrawing) {
        if (premove) {
          onPremoveChange?.(null);
        }
        return;
      }
      e.preventDefault();
      setRightDragFrom(square);
      return;
    }

    if (e.button !== 0) {
      return;
    }

    if (manualArrows.length > 0 || markedSquares.length > 0) {
      setManualArrows([]);
      setMarkedSquares([]);
    }

    if (pendingPromotion) {
      return;
    }

    const piece = pieceMap.get(square) ?? null;

    // If a square was already selected and user clicks a target square, try moving
    if (selectedSquare && selectedSquare !== square) {
      const selectedPiece = pieceMap.get(selectedSquare);
      const canTarget =
        legalTargetSet.has(square) ||
        (canPremove &&
          selectedPiece &&
          allowedColor !== 'both' &&
          selectedPiece.color === allowedColor &&
          position.turn !== allowedColor);

      if (canTarget) {
        tryCommitMove(selectedSquare, square);
        return;
      }
    }

    if (premove && !piece) {
      onPremoveChange?.(null);
    }

    if (piece && isPlayableColor(piece.color)) {
      if (premove) {
        onPremoveChange?.(null);
      }
      setSelectedSquare((prev) => (prev === square ? null : square));
      e.currentTarget.setPointerCapture(e.pointerId);
      setDragState({
        from: square,
        piece: piece.type,
        color: piece.color,
        startX: e.clientX,
        startY: e.clientY,
        x: e.clientX,
        y: e.clientY,
        moved: false,
      });
    } else {
      setSelectedSquare(null);
    }
  };

  const handlePointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (!dragState) {
      return;
    }
    setDragState((prev) => {
      if (!prev) {
        return null;
      }
      const dist = Math.hypot(e.clientX - prev.startX, e.clientY - prev.startY);
      return {
        ...prev,
        x: e.clientX,
        y: e.clientY,
        moved: prev.moved || dist > 4,
      };
    });
  };

  const handlePointerUp = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button === 2 && rightDragFrom && allowDrawing) {
      const targetSquare = getSquareFromClientPoint(e.clientX, e.clientY);
      if (targetSquare) {
        if (targetSquare === rightDragFrom) {
          setMarkedSquares((prev) =>
            prev.includes(targetSquare)
              ? prev.filter((sq) => sq !== targetSquare)
              : [...prev, targetSquare],
          );
        } else {
          setManualArrows((prev) => {
            const exists = prev.some((a) => a.from === rightDragFrom && a.to === targetSquare);
            return exists
              ? prev.filter((a) => !(a.from === rightDragFrom && a.to === targetSquare))
              : [...prev, { from: rightDragFrom, to: targetSquare }];
          });
        }
      }
      setRightDragFrom(null);
      return;
    }

    if (!dragState) {
      return;
    }

    const dropSquare = getSquareFromClientPoint(e.clientX, e.clientY);
    if (dragState.moved && dropSquare && dropSquare !== dragState.from) {
      const committed = tryCommitMove(dragState.from, dropSquare);
      if (committed) {
        setSkipNextSlide(true);
      }
    }
    setDragState(null);
  };

  const displayRows = flipped ? [...RANKS].reverse() : RANKS;
  const displayCols = flipped ? [...FILES].reverse() : FILES;

  return (
    <div className="relative w-full mx-auto select-none">
      <div
        ref={boardRef}
        onContextMenu={(e) => e.preventDefault()}
        className="relative aspect-square w-full grid grid-cols-8 grid-rows-8 rounded-none sm:rounded-[2px] overflow-hidden shadow-none sm:shadow-xl border-y sm:border border-stone-700/60 dark:border-stone-700"
        style={{ touchAction: 'none' }}
      >
        {displayRows.map((rank, rowIdx) =>
          displayCols.map((file, colIdx) => {
            const square = `${file}${rank}` as Square;
            const fileNum = FILES.indexOf(file);
            const rankNum = Number(rank);
            const isLight = (fileNum + rankNum) % 2 === 1;
            const piece = pieceMap.get(square);
            const isSelected = selectedSquare === square;
            const isLastMove = lastMove?.from === square || lastMove?.to === square;
            const isPremove = premove?.from === square || premove?.to === square;
            const isMarked = markedSquares.includes(square);
            const isLegalTarget = legalTargetSet.has(square);
            const isCheckedKing = position.checkedKingSquare === square;
            const isCheckmatedKing = isCheckmate && isCheckedKing;
            const isWinnerKing = isCheckmate && winnerKingSquare === square;
            const isDrawKing = isDraw && piece?.type === 'k';
            const isDraggedSource = dragState?.moved && dragState.from === square;
            const slide = animState.slides[square];

            let bgClass = isLight
              ? 'bg-[#ebecd0]'
              : 'bg-[#739552]';

            if (isPremove) {
              bgClass = isLight ? 'bg-rose-300' : 'bg-rose-500';
            } else if (isSelected) {
              bgClass = isLight ? 'bg-[#f5f682]' : 'bg-[#b9ca43]';
            } else if (isLastMove) {
              bgClass = isLight ? 'bg-[#f5f682]/85' : 'bg-[#baca44]';
            }

            const cursorClass = dragState?.moved
              ? 'cursor-grabbing'
              : (piece && isPlayableColor(piece.color)) || isLegalTarget
                ? 'cursor-pointer'
                : 'cursor-default';

            return (
              <div
                key={square}
                data-square={square}
                data-selected={isSelected ? 'true' : undefined}
                data-legal-target={isLegalTarget ? 'true' : undefined}
                onPointerDown={(e) => handlePointerDown(square, e)}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={() => setDragState(null)}
                className={`relative flex items-center justify-center ${bgClass} ${cursorClass} ${
                  slide ? 'z-20' : ''
                }`}
              >
                {isCheckedKing && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={
                      isCheckmatedKing
                        ? {
                            background:
                              'radial-gradient(circle at 50% 50%, rgba(239, 68, 68, 0.96) 0%, rgba(220, 38, 38, 0.82) 45%, rgba(153, 27, 27, 0.45) 78%, rgba(127, 29, 29, 0.2) 100%)',
                            boxShadow:
                              'inset 0 0 0 3px rgba(239, 68, 68, 0.95), inset 0 0 18px rgba(127, 29, 29, 0.75)',
                          }
                        : {
                            background:
                              'radial-gradient(circle at 50% 50%, rgba(239, 68, 68, 0.88) 0%, rgba(220, 38, 38, 0.58) 46%, rgba(185, 28, 28, 0.18) 76%, transparent 100%)',
                            boxShadow: 'inset 0 0 0 2px rgba(239, 68, 68, 0.72)',
                          }
                    }
                  />
                )}

                {isWinnerKing && (
                  <div
                    className="absolute inset-0 pointer-events-none"
                    style={{
                      background:
                        'radial-gradient(circle at 50% 50%, rgba(16, 185, 129, 0.55) 0%, rgba(16, 185, 129, 0.2) 60%, transparent 100%)',
                      boxShadow: 'inset 0 0 0 2px rgba(16, 185, 129, 0.75)',
                    }}
                  />
                )}

                {isMarked && (
                  <div className="absolute inset-0 bg-amber-500/45 pointer-events-none" />
                )}

                {colIdx === 0 && (
                  <span
                    className={`absolute top-0.5 left-1 text-[11px] sm:text-xs font-bold leading-none pointer-events-none ${
                      isLight ? 'text-[#739552]' : 'text-[#ebecd0]'
                    }`}
                  >
                    {rank}
                  </span>
                )}
                {rowIdx === 7 && (
                  <span
                    className={`absolute bottom-0.5 right-1 text-[11px] sm:text-xs font-bold leading-none pointer-events-none ${
                      isLight ? 'text-[#739552]' : 'text-[#ebecd0]'
                    }`}
                  >
                    {file}
                  </span>
                )}

                {piece && !isDraggedSource && (
                  <div
                    key={slide ? `slide-${slide.id}` : 'static'}
                    style={
                      slide
                        ? ({
                            '--slide-x': `${slide.deltaCols * 100}%`,
                            '--slide-y': `${slide.deltaRows * 100}%`,
                          } as CSSProperties)
                        : undefined
                    }
                    onAnimationEnd={
                      slide
                        ? () => {
                            setAnimState((prev) => {
                              if (!prev.slides[square]) {
                                return prev;
                              }
                              const rest = { ...prev.slides };
                              delete rest[square];
                              return { ...prev, slides: rest };
                            });
                          }
                        : undefined
                    }
                    className={`absolute inset-0 flex items-center justify-center pointer-events-none z-10 ${
                      slide ? 'animate-piece-slide' : ''
                    }`}
                  >
                    <div
                      className={`w-[84%] h-[84%] transition-transform duration-300 ${
                        isCheckmatedKing ? 'rotate-[14deg]' : ''
                      }`}
                    >
                      <ChessPieceSvg type={piece.type} color={piece.color} />
                    </div>
                  </div>
                )}

                {isCheckmatedKing && (
                  <div
                    data-testid="checkmate-loser-badge"
                    className="absolute top-[3%] right-[3%] w-[34%] h-[34%] rounded-full bg-[#dc2626] text-white font-extrabold text-sm sm:text-lg lg:text-xl leading-none flex items-center justify-center ring-2 ring-white dark:ring-stone-900 shadow-md z-30 pointer-events-none"
                  >
                    #
                  </div>
                )}

                {isWinnerKing && (
                  <div
                    data-testid="checkmate-winner-badge"
                    className="absolute top-[3%] right-[3%] w-[34%] h-[34%] rounded-full bg-emerald-600 text-amber-200 flex items-center justify-center ring-2 ring-white dark:ring-stone-900 shadow-md z-30 pointer-events-none"
                  >
                    <Crown className="w-[62%] h-[62%]" />
                  </div>
                )}

                {isDrawKing && (
                  <div
                    data-testid="draw-king-badge"
                    className="absolute top-[3%] right-[3%] w-[34%] h-[34%] rounded-full bg-stone-600 text-white font-bold text-sm sm:text-lg lg:text-xl leading-none flex items-center justify-center ring-2 ring-white dark:ring-stone-900 shadow-md z-30 pointer-events-none"
                  >
                    ½
                  </div>
                )}

                {moveBadge &&
                  moveBadge.square === square &&
                  !isCheckmatedKing &&
                  !isWinnerKing &&
                  !isDrawKing && (
                    <div
                      data-testid="board-move-badge"
                      data-category={moveBadge.category}
                      className={`absolute top-[3%] right-[3%] w-[34%] h-[34%] rounded-full text-white font-extrabold leading-none tracking-tighter flex items-center justify-center ring-2 ring-white dark:ring-stone-900 shadow-md z-30 pointer-events-none ${
                        CATEGORY_VISUALS[moveBadge.category].symbol.length > 1
                          ? 'text-xs sm:text-base lg:text-lg'
                          : 'text-sm sm:text-lg lg:text-xl'
                      } ${CATEGORY_VISUALS[moveBadge.category].bgClass}`}
                    >
                      <CategorySymbol category={moveBadge.category} />
                    </div>
                  )}

                {isLegalTarget && !piece && (
                  <div className="w-[32%] h-[32%] rounded-full bg-black/18 pointer-events-none z-20" />
                )}
                {isLegalTarget && piece && (
                  <svg
                    viewBox="0 0 100 100"
                    aria-hidden="true"
                    className="absolute inset-0 w-full h-full pointer-events-none z-20"
                  >
                    <circle
                      cx="50"
                      cy="50"
                      r="43.5"
                      fill="none"
                      stroke="rgba(0, 0, 0, 0.17)"
                      strokeWidth="9"
                    />
                  </svg>
                )}
              </div>
            );
          }),
        )}

        {/* SVG Arrows overlay (best move green + hint sky + manual right-click amber) */}
        <svg
          viewBox="0 0 800 800"
          className="absolute inset-0 w-full h-full pointer-events-none z-30"
        >
          {hintArrow && (
            <BoardArrowSvg
              from={hintArrow.from}
              to={hintArrow.to}
              flipped={flipped}
              color="#0ea5e9"
              strokeWidth={14}
              headWidth={15}
              headLength={24}
              opacity={0.82}
              testId="hint-arrow"
            />
          )}
          {bestMoveArrow && (
            <BoardArrowSvg
              from={bestMoveArrow.from}
              to={bestMoveArrow.to}
              flipped={flipped}
              color="#16a34a"
              strokeWidth={15}
              headWidth={16}
              headLength={26}
              opacity={0.88}
              testId="best-move-arrow"
            />
          )}
          {manualArrows.map((arrow) => (
            <BoardArrowSvg
              key={`${arrow.from}-${arrow.to}`}
              from={arrow.from}
              to={arrow.to}
              flipped={flipped}
              color="#f59e0b"
              strokeWidth={13}
              headWidth={15}
              headLength={24}
              opacity={0.82}
            />
          ))}
        </svg>

        {/* Promotion modal */}
        {pendingPromotion && (
          <div className="absolute inset-0 z-40 bg-black/55 flex items-center justify-center p-4">
            <div className="bg-surface-card text-stone-900 dark:text-stone-100 rounded-xl p-4 shadow-2xl border border-line-strong text-center">
              <p className="text-sm font-semibold mb-3">{promotionPromptLabel}</p>
              <div className="flex gap-2">
                {(['q', 'r', 'b', 'n'] as const).map((promo) => (
                  <button
                    key={promo}
                    type="button"
                    data-promo={promo}
                    onClick={() => {
                      onMove({
                        from: pendingPromotion.from,
                        to: pendingPromotion.to,
                        promotion: promo,
                      });
                      setPendingPromotion(null);
                    }}
                    className="w-14 h-14 p-1.5 rounded-lg bg-surface-subtle hover:bg-emerald-500/15 border border-line-strong transition cursor-pointer"
                  >
                    <ChessPieceSvg type={promo} color={position.turn} />
                  </button>
                ))}
              </div>
            </div>
          </div>
        )}
      </div>

      {/* Floating dragged piece */}
      {dragState?.moved && (
        <div
          data-testid="dragged-piece-ghost"
          className="fixed z-50 pointer-events-none w-16 h-16 -translate-x-1/2 -translate-y-1/2"
          style={{ left: dragState.x, top: dragState.y }}
        >
          <ChessPieceSvg type={dragState.piece} color={dragState.color} />
        </div>
      )}
    </div>
  );
}
