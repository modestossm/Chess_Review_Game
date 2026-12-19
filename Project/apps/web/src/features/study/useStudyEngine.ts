import { useEffect, useMemo, useRef, useState } from 'react';
import type { NormalizedScore } from '@chess/engine-adapter';
import { convertUciPvToSan, formatScore } from '@chess/review-core';
import type { BoardArrow } from '../../components/ChessBoard';
import { analyzeSinglePosition, resetEngineWorker } from '../../services/engineService';
import { uciToBoardArrow } from '../../utils/chessDisplay';

export interface StudyEngineLine {
  evalText: string;
  pvSan: string[];
  bestMoveUci?: string;
}

export function useStudyEngine(displayedFen: string, enabled: boolean) {
  const [engineScore, setEngineScore] = useState<NormalizedScore>({ type: 'cp', value: 0 });
  const [engineLines, setEngineLines] = useState<StudyEngineLine[]>([]);
  const [engineBusy, setEngineBusy] = useState(false);
  const engineAbortRef = useRef<AbortController | null>(null);

  useEffect(() => {
    if (!enabled) {
      setEngineLines([]);
      setEngineBusy(false);
      return;
    }
    engineAbortRef.current?.abort();
    const controller = new AbortController();
    engineAbortRef.current = controller;
    setEngineBusy(true);

    const timer = setTimeout(() => {
      void (async () => {
        try {
          const analysis = await analyzeSinglePosition(displayedFen, {
            depth: 10,
            multiPv: 2,
            signal: controller.signal,
          });
          if (controller.signal.aborted) return;
          const top = analysis.lines[0];
          if (top) {
            setEngineScore(top.score);
          }
          setEngineLines(
            analysis.lines.slice(0, 2).map((line) => ({
              evalText: formatScore(line.score),
              pvSan: convertUciPvToSan(displayedFen, line.pv, 5),
              bestMoveUci: line.bestMove || line.pv[0],
            })),
          );
        } catch (err) {
          if (
            (err as Error)?.name !== 'AbortError' &&
            (err as Error)?.name !== 'EngineAbortedError'
          ) {
            resetEngineWorker();
          }
        } finally {
          if (!controller.signal.aborted) {
            setEngineBusy(false);
          }
        }
      })();
    }, 250);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [displayedFen, enabled]);

  const bestMoveArrow = useMemo<BoardArrow | null>(() => {
    if (!enabled) return null;
    const arrow = uciToBoardArrow(engineLines[0]?.bestMoveUci, '#16a34a');
    return arrow ? { from: arrow.from, to: arrow.to } : null;
  }, [enabled, engineLines]);

  return { engineScore, engineLines, engineBusy, bestMoveArrow };
}
