import { useId, useState, type ReactNode } from 'react';
import {
  formatScore,
  type EvalPoint,
  type GamePhase,
  type ReviewedMove,
} from '@chess/review-core';
import { useI18n } from '../i18n/I18nContext';
import { CATEGORY_VISUALS } from './categoryVisuals';

interface EvalChartProps {
  points: EvalPoint[];
  activePly: number;
  worstPlies?: Set<number>;
  moves?: ReviewedMove[];
  turningPointPly?: number | null;
  onSelectPly: (ply: number) => void;
  compact?: boolean;
  footerRight?: ReactNode;
}

const CHART_CRITICAL_CATEGORIES = new Set(['brilliant', 'miss', 'blunder']);

const PHASE_COLORS: Record<GamePhase, string> = {
  opening: '#a88865',
  middlegame: '#10b981',
  endgame: '#5c8bb0',
};

interface ChartCoord {
  x: number;
  y: number;
  xPct: number;
  yPct: number;
  pt: EvalPoint;
}

function buildSmoothPath(coords: readonly ChartCoord[], minY: number, maxY: number): string {
  if (coords.length === 0) return '';
  if (coords.length === 1) {
    return `M ${coords[0]!.x.toFixed(1)} ${coords[0]!.y.toFixed(1)}`;
  }

  let d = `M ${coords[0]!.x.toFixed(1)} ${coords[0]!.y.toFixed(1)}`;
  for (let i = 0; i < coords.length - 1; i += 1) {
    const p0 = coords[Math.max(0, i - 1)]!;
    const p1 = coords[i]!;
    const p2 = coords[i + 1]!;
    const p3 = coords[Math.min(coords.length - 1, i + 2)]!;

    const cp1x = p1.x + (p2.x - p0.x) / 6;
    const cp1y = Math.min(maxY, Math.max(minY, p1.y + (p2.y - p0.y) / 6));
    const cp2x = p2.x - (p3.x - p1.x) / 6;
    const cp2y = Math.min(maxY, Math.max(minY, p2.y - (p3.y - p1.y) / 6));

    d += ` C ${cp1x.toFixed(1)} ${cp1y.toFixed(1)}, ${cp2x.toFixed(1)} ${cp2y.toFixed(1)}, ${p2.x.toFixed(1)} ${p2.y.toFixed(1)}`;
  }
  return d;
}

export function EvalChart({
  points,
  activePly,
  worstPlies = new Set(),
  moves,
  turningPointPly = null,
  onSelectPly,
  compact = false,
  footerRight,
}: EvalChartProps) {
  const { t } = useI18n();
  const [hoverIdx, setHoverIdx] = useState<number | null>(null);
  const gradUid = useId().replace(/:/g, '');

  if (points.length === 0) {
    return null;
  }

  const width = 600;
  const height = 108;
  const padY = 9;
  const maxIdx = Math.max(1, points.length - 1);

  const coords: ChartCoord[] = points.map((pt, idx) => {
    const xPct = (idx / maxIdx) * 100;
    const x = (idx / maxIdx) * width;
    const yRatio = (100 - pt.whiteWinPercent) / 100;
    const y = padY + yRatio * (height - padY * 2);
    const yPct = (y / height) * 100;
    return { x, y, xPct, yPct, pt };
  });

  const moveByPly = new Map<number, ReviewedMove>();
  const phaseCounts: Record<GamePhase, number> = { opening: 0, middlegame: 0, endgame: 0 };
  if (moves) {
    for (const move of moves) {
      moveByPly.set(move.ply, move);
      const phase = move.phase ?? 'middlegame';
      phaseCounts[phase] += 1;
    }
  }

  const linePath = buildSmoothPath(coords, padY, height - padY);
  const areaPath =
    coords.length === 1
      ? `M 0 ${height} L 0 ${coords[0]!.y.toFixed(1)} L ${width} ${coords[0]!.y.toFixed(1)} L ${width} ${height} Z`
      : `${linePath} L ${width} ${height} L 0 ${height} Z`;

  const activeCoord = coords.find((c) => c.pt.ply === activePly) ?? coords[0]!;
  const hoverCoord = hoverIdx !== null ? coords[hoverIdx] ?? null : null;

  const activeLabel = activeCoord.pt.ply === 0 ? t.review.startPos : activeCoord.pt.label;
  const activeScoreText = formatScore(activeCoord.pt.score);
  const whiteFavored =
    activeCoord.pt.score.type === 'mate'
      ? activeCoord.pt.score.value >= 0
      : activeCoord.pt.score.value >= 0;

  const isTurningActive = turningPointPly !== null && activeCoord.pt.ply === turningPointPly;
  const totalPlies = points.length - 1;
  const totalFullMoves = Math.ceil(totalPlies / 2);

  const whiteGradId = `evalWhiteGrad-${gradUid}`;
  const blackGradId = `evalBlackGrad-${gradUid}`;

  const hoverMove = hoverCoord ? moveByPly.get(hoverCoord.pt.ply) : undefined;
  const hoverLabel =
    hoverCoord && hoverCoord.pt.ply === 0 ? t.review.startPos : hoverCoord?.pt.label ?? '';
  const hoverCategoryLabel = hoverMove?.category
    ? ` (${t.review.categories[hoverMove.category]})`
    : '';

  return (
    <div
      data-testid="eval-chart-card"
      className="w-full rounded-xl border border-stone-300 dark:border-[#35322d] bg-white dark:bg-[#22201d] text-stone-900 dark:text-[#f5f2eb] overflow-hidden shadow-xs"
    >
      {/* Header bar */}
      <div
        data-testid="eval-chart-header"
        className="flex flex-nowrap items-center justify-between gap-1.5 sm:gap-2 h-[30px] lg:[@media(min-height:780px)]:h-[36px] overflow-hidden px-2 sm:px-2.5 lg:[@media(min-height:780px)]:px-3 border-b border-stone-200 dark:border-[#35322d]/80"
      >
        <div className="flex items-center gap-1.5 min-w-0 shrink-0">
          <span className="font-mono text-[11px] sm:text-xs font-bold tracking-tight whitespace-nowrap">
            {activeLabel}
          </span>
          <span
            data-testid="eval-chart-score-pill"
            className={`inline-flex items-center px-1.5 sm:px-2 py-0.5 rounded-md font-mono text-[11px] sm:text-xs leading-tight font-extrabold border whitespace-nowrap shrink-0 ${
              whiteFavored
                ? 'bg-[#f2efe8] text-[#1c1917] border-stone-300'
                : 'bg-[#2b2926] text-[#f5f2eb] border-stone-600'
            }`}
          >
            {activeScoreText}
          </span>
          {isTurningActive && (
            <span
              title={t.review.turningPoint}
              className="inline-flex items-center gap-1 px-1 sm:px-1.5 py-0.5 rounded bg-pink-500/15 text-pink-500 text-[10px] sm:text-[11px] leading-tight font-semibold whitespace-nowrap shrink-0"
            >
              <span>◆</span>
              <span className="hidden sm:inline">{t.review.turningPoint}</span>
            </span>
          )}
        </div>
        {footerRight && (
          <div className="flex items-center justify-end gap-1.5 sm:gap-2 min-w-0 flex-1 overflow-hidden">
            {footerRight}
          </div>
        )}
      </div>

      {/* Interactive smooth curve canvas */}
      <div className="px-2 sm:px-2.5 pt-1 pb-1 lg:[@media(min-height:780px)]:px-3 lg:[@media(min-height:780px)]:pt-2 lg:[@media(min-height:780px)]:pb-1.5">
        <div
          className={`relative w-full rounded-lg overflow-hidden border border-stone-300 dark:border-[#35322d] bg-[#1b1916] cursor-crosshair select-none ${
            compact
              ? 'h-[44px] [@media(max-width:1023px)_and_(min-height:840px)]:h-[56px] lg:[@media(min-height:780px)]:h-[76px] lg:[@media(min-height:900px)]:h-[96px]'
              : 'h-[108px]'
          }`}
          onMouseMove={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            setHoverIdx(Math.round(ratio * maxIdx));
          }}
          onMouseLeave={() => setHoverIdx(null)}
          onClick={(e) => {
            const rect = e.currentTarget.getBoundingClientRect();
            const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
            const target = points[Math.round(ratio * maxIdx)];
            if (target) {
              onSelectPly(target.ply);
            }
          }}
        >
          {/* Scale ticks */}
          <span className="absolute left-1.5 top-1 text-[10px] leading-none font-mono text-stone-400/75 pointer-events-none z-10">
            +3
          </span>
          <span className="absolute left-1.5 top-1/2 -translate-y-1/2 text-[10px] leading-none font-mono text-stone-400/65 pointer-events-none z-10">
            0.0
          </span>
          <span className="absolute left-1.5 bottom-1 text-[10px] leading-none font-mono text-stone-400/75 pointer-events-none z-10">
            -3
          </span>

          <svg
            viewBox={`0 0 ${width} ${height}`}
            preserveAspectRatio="none"
            className="w-full h-full block"
          >
            <defs>
              <linearGradient id={whiteGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#f5f2ea" stopOpacity="0.96" />
                <stop offset="100%" stopColor="#ded8ca" stopOpacity="0.88" />
              </linearGradient>
              <linearGradient id={blackGradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="#1f1d1a" />
                <stop offset="100%" stopColor="#2c2925" />
              </linearGradient>
            </defs>

            <rect x="0" y="0" width={width} height={height} fill={`url(#${blackGradId})`} />
            <path d={areaPath} fill={`url(#${whiteGradId})`} />
            <line
              x1="0"
              y1="24"
              x2={width}
              y2="24"
              stroke="#ffffff"
              strokeOpacity="0.08"
              strokeWidth="1"
            />
            <line
              x1="0"
              y1={height / 2}
              x2={width}
              y2={height / 2}
              stroke="#a8a29e"
              strokeOpacity="0.45"
              strokeDasharray="4 4"
              strokeWidth="1"
            />
            <line
              x1="0"
              y1="84"
              x2={width}
              y2="84"
              stroke="#ffffff"
              strokeOpacity="0.08"
              strokeWidth="1"
            />
            <path
              d={linePath}
              fill="none"
              stroke="#10b981"
              strokeOpacity="0.72"
              strokeWidth="1.8"
            />
          </svg>

          {/* Non-distorted HTML markers for critical moments & turning point */}
          <div className="absolute inset-0 pointer-events-none z-10">
            {coords.map((c) => {
              const move = moveByPly.get(c.pt.ply);
              const cat = move?.category;
              const isTurning = turningPointPly !== null && c.pt.ply === turningPointPly;

              if (isTurning) {
                return (
                  <div
                    key={`turning-${c.pt.ply}`}
                    style={{ left: `${c.xPct}%`, top: `${c.yPct}%` }}
                    className="absolute w-3 h-3 -translate-x-1/2 -translate-y-1/2 rotate-45 rounded-[2px] bg-pink-500 ring-2 ring-white shadow-sm"
                  />
                );
              }

              if (cat && CHART_CRITICAL_CATEGORIES.has(cat)) {
                return (
                  <div
                    key={`cat-${c.pt.ply}`}
                    style={{
                      left: `${c.xPct}%`,
                      top: `${c.yPct}%`,
                      backgroundColor: CATEGORY_VISUALS[cat].hex,
                    }}
                    className="absolute w-2.5 h-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full ring-[1.5px] ring-white shadow-sm"
                  />
                );
              }

              if (!moves && worstPlies.has(c.pt.ply)) {
                return (
                  <div
                    key={`worst-${c.pt.ply}`}
                    style={{ left: `${c.xPct}%`, top: `${c.yPct}%` }}
                    className="absolute w-2.5 h-2.5 -translate-x-1/2 -translate-y-1/2 rounded-full bg-rose-500 ring-[1.5px] ring-white shadow-sm"
                  />
                );
              }

              return null;
            })}
          </div>

          {/* Active ply beam + handle */}
          <div
            style={{ left: `${activeCoord.xPct}%` }}
            className="absolute top-0 bottom-0 w-[2px] -translate-x-1/2 bg-amber-400/90 pointer-events-none z-20"
          />
          <div
            style={{ left: `${activeCoord.xPct}%`, top: `${activeCoord.yPct}%` }}
            className="absolute w-3 h-3 -translate-x-1/2 -translate-y-1/2 rounded-full bg-amber-400 ring-2 ring-[#1c1917] shadow pointer-events-none z-30"
          />

          {/* Hover crosshair + tooltip */}
          {hoverCoord && (
            <>
              <div
                style={{ left: `${hoverCoord.xPct}%` }}
                className="absolute top-0 bottom-0 w-[1px] -translate-x-1/2 bg-stone-300/50 pointer-events-none z-20"
              />
              <div
                style={{ left: `${Math.min(82, Math.max(18, hoverCoord.xPct))}%` }}
                className="absolute top-1.5 -translate-x-1/2 px-2 py-0.5 rounded-md bg-stone-950/95 border border-stone-700 text-stone-100 text-[11px] font-mono whitespace-nowrap shadow-lg pointer-events-none z-40"
              >
                {hoverLabel} · {formatScore(hoverCoord.pt.score)}
                {hoverCategoryLabel}
              </div>
            </>
          )}
        </div>

        {/* Phase strip & move ticks */}
        <div className="mt-1 space-y-0.5">
          {moves && moves.length > 0 && (
            <div className="h-[3px] w-full rounded-full overflow-hidden flex bg-stone-200 dark:bg-stone-800">
              {(['opening', 'middlegame', 'endgame'] as const).map((phase) => {
                const count = phaseCounts[phase];
                if (count === 0) return null;
                return (
                  <div
                    key={phase}
                    title={t.review.phases[phase]}
                    style={{
                      width: `${(count / moves.length) * 100}%`,
                      backgroundColor: PHASE_COLORS[phase],
                    }}
                    className="h-full opacity-85"
                  />
                );
              })}
            </div>
          )}

          <div className="flex items-center justify-between text-[10px] leading-none font-mono text-stone-500 dark:text-[#9c968b]">
            <span>{t.review.startPos}</span>
            {totalFullMoves >= 6 && (
              <span>{Math.max(1, Math.round(totalFullMoves * 0.33))}</span>
            )}
            {totalFullMoves >= 6 && (
              <span>{Math.max(2, Math.round(totalFullMoves * 0.66))}</span>
            )}
            <span>{totalFullMoves > 0 ? totalFullMoves : ''}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
