import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { readStorage, writeStorage } from '../services/clientStorage';

export type PieceStyle = 'classic' | 'sculpted' | 'modern';

interface PieceStyleContextValue {
  pieceStyle: PieceStyle;
  setPieceStyle: (next: PieceStyle) => void;
  togglePieceStyle: () => void;
}

const STORAGE_KEY = 'chess-review-piece-style';
const PIECE_STYLE_ORDER: readonly PieceStyle[] = ['modern', 'classic', 'sculpted'];
const PieceStyleContext = createContext<PieceStyleContextValue | null>(null);

function readInitialPieceStyle(): PieceStyle {
  const saved = readStorage(STORAGE_KEY);
  if (saved === 'classic' || saved === 'sculpted' || saved === 'modern') {
    return saved;
  }
  return 'modern';
}

export function PieceStyleProvider({ children }: { children: ReactNode }) {
  const [pieceStyle, setPieceStyleState] = useState<PieceStyle>(readInitialPieceStyle);

  useEffect(() => {
    writeStorage(STORAGE_KEY, pieceStyle);
  }, [pieceStyle]);

  const setPieceStyle = useCallback((next: PieceStyle) => {
    setPieceStyleState(next);
  }, []);

  const togglePieceStyle = useCallback(() => {
    setPieceStyleState((prev) => {
      const idx = PIECE_STYLE_ORDER.indexOf(prev);
      return PIECE_STYLE_ORDER[(idx + 1) % PIECE_STYLE_ORDER.length] ?? 'modern';
    });
  }, []);

  const value = useMemo(
    () => ({ pieceStyle, setPieceStyle, togglePieceStyle }),
    [pieceStyle, setPieceStyle, togglePieceStyle],
  );

  return <PieceStyleContext.Provider value={value}>{children}</PieceStyleContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePieceStyle(): PieceStyleContextValue {
  const ctx = useContext(PieceStyleContext);
  if (!ctx) {
    throw new Error('usePieceStyle must be used inside PieceStyleProvider');
  }
  return ctx;
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePieceStyleOptional(): PieceStyle {
  const ctx = useContext(PieceStyleContext);
  return ctx?.pieceStyle ?? 'modern';
}
