import type { ReactNode } from 'react';
import { formatScore, type EvalPoint } from '@chess/review-core';

interface EvalChartProps {
  points: EvalPoint[];
  activePly: number;
  worstPlies: Set<number>;
  onSelectPly: (ply: number) => void;
  compact?: boolean;
  footerRight?: ReactNode;
}

export function EvalChart({
  points,
  activePly,
  worstPlies,
  onSelectPly,
  compact = false,
  footerRight,
}: EvalChartProps) {
  if (points.length === 0) {
    return null;
  }

  const width = 600;
  const height = 120;
  const maxIdx = Math.max(1, points.length - 1);

  const coords = points.map((pt, idx) => {
    const x = (idx / maxIdx) * width;
    const y = ((100 - pt.whiteWinPercent) / 100) * height;
    return { x, y, pt };
  });

  const areaPath = [
    `M 0 ${height}`,
    ...coords.map((c) => `L ${c.x.toFixed(1)} ${c.y.toFixed(1)}`),
    `L ${width} ${height}`,
    'Z',
  ].join(' ');

  const linePath = coords
    .map((c, idx) => `${idx === 0 ? 'M' : 'L'} ${c.x.toFixed(1)} ${c.y.toFixed(1)}`)
    .join(' ');

  const activeCoord = coords.find((c) => c.pt.ply === activePly) ?? coords[0];

  return (
    <div className="w-full rounded-lg overflow-hidden border border-stone-300 dark:border-stone-800 bg-stone-800">
      <svg
        viewBox={`0 0 ${width} ${height}`}
        className={`w-full cursor-pointer block ${compact ? 'h-14 sm:h-16' : 'h-20'}`}
        preserveAspectRatio="none"
        onClick={(e) => {
          const rect = e.currentTarget.getBoundingClientRect();
          const ratio = Math.min(1, Math.max(0, (e.clientX - rect.left) / rect.width));
          const targetIdx = Math.round(ratio * maxIdx);
          const target = points[targetIdx];
          if (target) {
            onSelectPly(target.ply);
          }
        }}
      >
        {/* Black background, white winning area */}
        <rect x="0" y="0" width={width} height={height} fill="#262421" />
        <path d={areaPath} fill="#ece9e1" />
        <line x1="0" y1={height / 2} x2={width} y2={height / 2} stroke="#78716c" strokeDasharray="4 4" strokeWidth="1" />
        <path d={linePath} fill="none" stroke="#10b981" strokeWidth="2" />

        {coords
          .filter((c) => worstPlies.has(c.pt.ply))
          .map((c) => (
            <circle
              key={`worst-${c.pt.ply}`}
              cx={c.x}
              cy={c.y}
              r="5"
              fill="#ef4444"
              stroke="#ffffff"
              strokeWidth="1.5"
            />
          ))}

        {activeCoord && (
          <>
            <line
              x1={activeCoord.x}
              y1="0"
              x2={activeCoord.x}
              y2={height}
              stroke="#f59e0b"
              strokeWidth="2"
            />
            <circle
              cx={activeCoord.x}
              cy={activeCoord.y}
              r="5.5"
              fill="#f59e0b"
              stroke="#1c1917"
              strokeWidth="1.5"
            />
          </>
        )}
      </svg>
      {activeCoord && (
        <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 py-1 text-xs bg-stone-900 text-stone-300">
          <div className="flex items-center gap-2 min-w-0">
            <span className="truncate">{activeCoord.pt.label}</span>
            <span className="font-mono font-semibold text-white shrink-0">
              {formatScore(activeCoord.pt.score)}
            </span>
          </div>
          {footerRight && <div className="flex items-center gap-2 shrink-0">{footerRight}</div>}
        </div>
      )}
    </div>
  );
}
