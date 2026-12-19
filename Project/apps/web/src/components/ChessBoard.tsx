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
import { computePieceSlides, type PieceSlideOffset } from './pieceSlide';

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

function squareToGridCoords(square: Square, flipped: boolean): { col: number; row: number } {
  const fileIndex = FILES.indexOf(square[0] as (typeof FILES)[number]);
  const rankNum = Number(square[1]);
  const baseCol = fileIndex;
  const baseRow = 8 - rankNum;
  return {
    col: flipped ? 7 - baseCol : baseCol,
    row: flipped ? 7 - baseRow : baseRow,
  };
}

function arrowGeometry(from: Square, to: Square, flipped: boolean) {
  const start = squareToGridCoords(from, flipped);
  const end = squareToGridCoords(to, flipped);
  const x1 = start.col * 100 + 50;
  const y1 = start.row * 100 + 50;
  const x2 = end.col * 100 + 50;
  const y2 = end.row * 100 + 50;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const len = Math.hypot(dx, dy) || 1;
  const ux = dx / len;
  const uy = dy / len;
  const shortenEnd = 22;
  const shortenStart = 12;
  return {
    x1: x1 + ux * shortenStart,
    y1: y1 + uy * shortenStart,
    x2: x2 - ux * shortenEnd,
    y2: y2 - uy * shortenEnd,
    tipX: x2 - ux * 6,
    tipY: y2 - uy * 6,
    ux,
    uy,
  };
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

    const cells = position.board.flat();
    setSelectedSquare((prev) => {
      if (!prev) {
        return null;
      }
      const current = cells.find((cell) => cell?.square === prev);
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
      const current = cells.find((cell) => cell?.square === prev.from);
      if (!current || current.type !== prev.piece || current.color !== prev.color) {
        return null;
      }
      if (allowedColor === 'both') {
        return current.color === position.turn ? prev : null;
      }
      return current.color === allowedColor ? prev : null;
    });
  }, [allowedColor, fen, interactive, position.board, position.gameOver.isOver, position.turn]);

  const legalTargets = useMemo(() => {
    if (!selectedSquare) {
      return [];
    }
    const pieceAtSelected = position.board
      .flat()
      .find((cell) => cell?.square === selectedSquare);
    if (!pieceAtSelected || pieceAtSelected.color !== position.turn) {
      return [];
    }
    return getLegalMovesForSquare(fen, selectedSquare);
  }, [fen, position.board, position.turn, selectedSquare]);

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
      const movingPiece = position.board.flat().find((p) => p?.square === from);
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
    [allowedColor, canPremove, fen, onMove, onPremoveChange, position.board, position.turn],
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

    const piece = position.board.flat().find((p) => p?.square === square) ?? null;

    // If a square was already selected and user clicks a target square, try moving
    if (selectedSquare && selectedSquare !== square) {
      const selectedPiece = position.board.flat().find((p) => p?.square === selectedSquare);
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

  return (
    <div className="relative w-full mx-auto select-none">
      <div
        ref={boardRef}
        onContextMenu={(e) => e.preventDefault()}
        className="relative aspect-square w-full grid grid-cols-8 grid-rows-8 rounded-[2px] overflow-hidden shadow-xl border border-stone-700/60 dark:border-stone-700"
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

        {/* SVG Arrows overlay (best move green + manual right-click amber) */}
        <svg
          viewBox="0 0 800 800"
          className="absolute inset-0 w-full h-full pointer-events-none z-30"
        >
          {hintArrow && (() => {
            const g = arrowGeometry(hintArrow.from, hintArrow.to, flipped);
            const perpX = -g.uy * 15;
            const perpY = g.ux * 15;
            const baseArrowX = g.tipX - g.ux * 24;
            const baseArrowY = g.tipY - g.uy * 24;
            return (
              <g key="hint-arrow" data-testid="hint-arrow" opacity="0.82">
                <line
                  x1={g.x1}
                  y1={g.y1}
                  x2={baseArrowX}
                  y2={baseArrowY}
                  stroke="#6366f1"
                  strokeWidth="14"
                  strokeLinecap="round"
                />
                <polygon
                  points={`${g.tipX},${g.tipY} ${baseArrowX + perpX},${baseArrowY + perpY} ${baseArrowX - perpX},${baseArrowY - perpY}`}
                  fill="#6366f1"
                />
              </g>
            );
          })()}

          {bestMoveArrow && (() => {
            const g = arrowGeometry(bestMoveArrow.from, bestMoveArrow.to, flipped);
            const perpX = -g.uy * 16;
            const perpY = g.ux * 16;
            const baseArrowX = g.tipX - g.ux * 26;
            const baseArrowY = g.tipY - g.uy * 26;
            return (
              <g key="best-move-arrow" data-testid="best-move-arrow" opacity="0.88">
                <line
                  x1={g.x1}
                  y1={g.y1}
                  x2={baseArrowX}
                  y2={baseArrowY}
                  stroke="#16a34a"
                  strokeWidth="15"
                  strokeLinecap="round"
                />
                <polygon
                  points={`${g.tipX},${g.tipY} ${baseArrowX + perpX},${baseArrowY + perpY} ${baseArrowX - perpX},${baseArrowY - perpY}`}
                  fill="#16a34a"
                />
              </g>
            );
          })()}

          {manualArrows.map((arrow) => {
            const g = arrowGeometry(arrow.from, arrow.to, flipped);
            const perpX = -g.uy * 15;
            const perpY = g.ux * 15;
            const baseArrowX = g.tipX - g.ux * 24;
            const baseArrowY = g.tipY - g.uy * 24;
            return (
              <g key={`${arrow.from}-${arrow.to}`} opacity="0.82">
                <line
                  x1={g.x1}
                  y1={g.y1}
                  x2={baseArrowX}
                  y2={baseArrowY}
                  stroke="#f59e0b"
                  strokeWidth="13"
                  strokeLinecap="round"
                />
                <polygon
                  points={`${g.tipX},${g.tipY} ${baseArrowX + perpX},${baseArrowY + perpY} ${baseArrowX - perpX},${baseArrowY - perpY}`}
                  fill="#f59e0b"
                />
              </g>
            );
          })}
        </svg>

        {/* Promotion modal */}
        {pendingPromotion && (
          <div className="absolute inset-0 z-40 bg-black/55 flex items-center justify-center p-4">
            <div className="bg-stone-900 text-stone-100 rounded-xl p-4 shadow-2xl border border-stone-700 text-center">
              <p className="text-sm font-medium mb-3">{promotionPromptLabel}</p>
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
                    className="w-14 h-14 p-1.5 rounded-lg bg-stone-800 hover:bg-emerald-600/30 border border-stone-600 transition cursor-pointer"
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
