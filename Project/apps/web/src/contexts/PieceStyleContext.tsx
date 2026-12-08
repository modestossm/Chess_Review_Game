import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';

export type PieceStyle = 'classic' | 'sculpted';

interface PieceStyleContextValue {
  pieceStyle: PieceStyle;
  setPieceStyle: (next: PieceStyle) => void;
  togglePieceStyle: () => void;
}

const STORAGE_KEY = 'chess-review-piece-style';
const PieceStyleContext = createContext<PieceStyleContextValue | null>(null);

function readInitialPieceStyle(): PieceStyle {
  if (typeof window === 'undefined') {
    return 'classic';
  }
  const saved = window.localStorage.getItem(STORAGE_KEY);
  return saved === 'sculpted' ? 'sculpted' : 'classic';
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
    setPieceStyleState((prev) => (prev === 'classic' ? 'sculpted' : 'classic'));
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
  return ctx?.pieceStyle ?? 'classic';
}
