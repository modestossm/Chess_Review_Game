import type { Color } from '@chess/chess-core';
import { ChessPieceSvg } from '../ChessPieces';

export type AvatarSize = 'xs' | 'sm' | 'md' | 'bar' | 'lg';

const SIZE_MAP: Record<AvatarSize, { box: string; radius: string; piece: string; text: string }> = {
  xs: { box: 'w-5 h-5', radius: 'rounded-sm', piece: 'w-3.5 h-3.5', text: 'text-[10px]' },
  sm: { box: 'w-7 h-7', radius: 'rounded-md', piece: 'w-4 h-4', text: 'text-xs' },
  bar: {
    box: 'w-7 h-7 [@media(min-height:720px)]:w-9 [@media(min-height:720px)]:h-9 sm:w-10 sm:h-10',
    radius: 'rounded-md',
    piece: 'w-4 h-4 [@media(min-height:720px)]:w-6 [@media(min-height:720px)]:h-6 sm:w-7 sm:h-7',
    text: 'text-xs [@media(min-height:720px)]:text-sm',
  },
  md: { box: 'w-9 h-9 sm:w-10 sm:h-10', radius: 'rounded-md', piece: 'w-6 h-6 sm:w-7 sm:h-7', text: 'text-sm' },
  lg: { box: 'w-20 h-20 sm:w-24 sm:h-24', radius: 'rounded-xl', piece: 'w-11 h-11', text: 'text-2xl' },
};

function getInitial(name: string): string {
  const match = name.trim().match(/[A-Za-z0-9À-ÿ]/);
  return match ? match[0].toUpperCase() : '?';
}

export interface AvatarProps {
  name: string;
  src?: string | null;
  size?: AvatarSize;
  fallbackPieceColor?: Color;
  imgTestId?: string;
  slotTestId?: string;
  className?: string;
}

export function Avatar({
  name,
  src,
  size = 'md',
  fallbackPieceColor,
  imgTestId,
  slotTestId,
  className = '',
}: AvatarProps) {
  const spec = SIZE_MAP[size];

  return (
    <div
      data-testid={slotTestId}
      className={`${spec.box} ${spec.radius} overflow-hidden shrink-0 border border-line-strong bg-surface-inset flex items-center justify-center ${className}`}
    >
      {src ? (
        <img
          src={src}
          alt={name}
          data-testid={imgTestId}
          className="w-full h-full object-cover"
        />
      ) : fallbackPieceColor ? (
        <div className={spec.piece}>
          <ChessPieceSvg type="p" color={fallbackPieceColor} />
        </div>
      ) : (
        <span className={`${spec.text} font-bold text-stone-700 dark:text-stone-300 select-none`}>
          {getInitial(name)}
        </span>
      )}
    </div>
  );
}
