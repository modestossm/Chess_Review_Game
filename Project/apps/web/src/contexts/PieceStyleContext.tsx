import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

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
  if (typeof window === 'undefined') {
    return 'modern';
  }
  const saved = window.localStorage.getItem(STORAGE_KEY);
  if (saved === 'classic' || saved === 'sculpted' || saved === 'modern') {
    return saved;
  }
  return 'modern';
}

export function PieceStyleProvider({ children }: { children: ReactNode }) {
  const [pieceStyle, setPieceStyleState] = useState<PieceStyle>(readInitialPieceStyle);

  useEffect(() => {
    window.localStorage.setItem(STORAGE_KEY, pieceStyle);
  }, [pieceStyle]);

  const setPieceStyle = (next: PieceStyle) => {
    setPieceStyleState(next);
  };

  const togglePieceStyle = () => {
    setPieceStyleState((prev) => {
      const idx = PIECE_STYLE_ORDER.indexOf(prev);
      return PIECE_STYLE_ORDER[(idx + 1) % PIECE_STYLE_ORDER.length] ?? 'modern';
    });
  };

  return (
    <PieceStyleContext.Provider value={{ pieceStyle, setPieceStyle, togglePieceStyle }}>
      {children}
    </PieceStyleContext.Provider>
  );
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
