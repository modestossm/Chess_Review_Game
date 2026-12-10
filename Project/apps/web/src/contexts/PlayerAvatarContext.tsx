import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import {
  encodeAvatarImageFile,
  loadPlayerAvatar,
  savePlayerAvatar,
} from '../services/playerAvatar';

interface PlayerAvatarContextValue {
  playerAvatarUrl: string | null;
  setPlayerAvatarFromFile: (file: File) => Promise<void>;
  clearPlayerAvatar: () => void;
}

const PlayerAvatarContext = createContext<PlayerAvatarContextValue | undefined>(undefined);

export function PlayerAvatarProvider({ children }: { children: ReactNode }) {
  const [playerAvatarUrl, setPlayerAvatarUrl] = useState<string | null>(() => loadPlayerAvatar());

  const setPlayerAvatarFromFile = useCallback(async (file: File) => {
    const encoded = await encodeAvatarImageFile(file);
    savePlayerAvatar(encoded);
    setPlayerAvatarUrl(encoded);
  }, []);

  const clearPlayerAvatar = useCallback(() => {
    savePlayerAvatar(null);
    setPlayerAvatarUrl(null);
  }, []);

  return (
    <PlayerAvatarContext.Provider
      value={{ playerAvatarUrl, setPlayerAvatarFromFile, clearPlayerAvatar }}
    >
      {children}
    </PlayerAvatarContext.Provider>
  );
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePlayerAvatar(): PlayerAvatarContextValue {
  const ctx = useContext(PlayerAvatarContext);
  if (!ctx) {
    throw new Error('usePlayerAvatar must be used within PlayerAvatarProvider');
  }
  return ctx;
}
