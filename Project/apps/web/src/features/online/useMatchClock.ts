import { useEffect, useState } from 'react';
import type { OnlineMatchState } from '../../services/realtimeClient';

export function useMatchClock(match: OnlineMatchState | null): {
  white: number | null;
  black: number | null;
} {
  const [displayClocks, setDisplayClocks] = useState<{
    white: number | null;
    black: number | null;
  }>({ white: null, black: null });

  useEffect(() => {
    if (!match) {
      setDisplayClocks({ white: null, black: null });
      return;
    }
    setDisplayClocks({ white: match.whiteTimeMs, black: match.blackTimeMs });

    if (
      match.status !== 'in_progress' ||
      match.initialTimeMs === null ||
      match.moves.length === 0
    ) {
      return;
    }

    const syncedAt = Date.now();
    const baseWhite = match.whiteTimeMs ?? 0;
    const baseBlack = match.blackTimeMs ?? 0;
    const activeTurn = match.turn;

    const timer = setInterval(() => {
      const elapsed = Math.max(0, Date.now() - syncedAt);
      setDisplayClocks({
        white: activeTurn === 'w' ? Math.max(0, baseWhite - elapsed) : baseWhite,
        black: activeTurn === 'b' ? Math.max(0, baseBlack - elapsed) : baseBlack,
      });
    }, 100);

    return () => clearInterval(timer);
  }, [match]);

  return displayClocks;
}
