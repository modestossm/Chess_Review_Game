import { useCallback } from 'react';
import type { MoveRecord } from '@chess/chess-core';
import { soundService } from '../services/sound';

export function useMoveSound() {
  const playMoveSound = useCallback((move: MoveRecord, isGameOver = false) => {
    if (isGameOver) {
      soundService.playGameEnd();
    } else if (move.san.includes('+') || move.san.includes('#')) {
      soundService.playCheck();
    } else if (move.flags.includes('k') || move.flags.includes('q')) {
      soundService.playCastle();
    } else if (move.captured) {
      soundService.playCapture();
    } else {
      soundService.playMove();
    }
  }, []);

  return playMoveSound;
}
