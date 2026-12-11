import { createContext, useCallback, useContext, useState, type ReactNode } from 'react';
import {
  DEFAULT_PLAYER_PROFILE,
  encodeAvatarImageFile,
  loadPlayerAvatar,
  loadPlayerProfile,
  savePlayerAvatar,
  savePlayerProfile,
  type PlayerProfile,
} from '../services/playerAvatar';

interface PlayerAvatarContextValue {
  playerAvatarUrl: string | null;
  setPlayerAvatarFromFile: (file: File) => Promise<void>;
  clearPlayerAvatar: () => void;
  profile: PlayerProfile;
  updateProfile: (patch: Partial<PlayerProfile>) => void;
  resetProfile: () => void;
}

const PlayerAvatarContext = createContext<PlayerAvatarContextValue | undefined>(undefined);

export function PlayerAvatarProvider({ children }: { children: ReactNode }) {
  const [playerAvatarUrl, setPlayerAvatarUrl] = useState<string | null>(() => loadPlayerAvatar());
  const [profile, setProfile] = useState<PlayerProfile>(() => loadPlayerProfile());

  const setPlayerAvatarFromFile = useCallback(async (file: File) => {
    const encoded = await encodeAvatarImageFile(file);
    savePlayerAvatar(encoded);
    setPlayerAvatarUrl(encoded);
  }, []);

  const clearPlayerAvatar = useCallback(() => {
    savePlayerAvatar(null);
    setPlayerAvatarUrl(null);
  }, []);

  const updateProfile = useCallback((patch: Partial<PlayerProfile>) => {
    setProfile((prev) => {
      const next: PlayerProfile = {
        displayName: (patch.displayName ?? prev.displayName).trim().slice(0, 60),
        bio: (patch.bio ?? prev.bio).trim().slice(0, 160),
        country: (patch.country ?? prev.country).trim().slice(0, 40),
        favoriteOpening: (patch.favoriteOpening ?? prev.favoriteOpening).trim().slice(0, 80),
      };
      savePlayerProfile(next);
      return next;
    });
  }, []);

  const resetProfile = useCallback(() => {
    const fresh = { ...DEFAULT_PLAYER_PROFILE };
    savePlayerProfile(fresh);
    setProfile(fresh);
  }, []);

  return (
    <PlayerAvatarContext.Provider
      value={{
        playerAvatarUrl,
        setPlayerAvatarFromFile,
        clearPlayerAvatar,
        profile,
        updateProfile,
        resetProfile,
      }}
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

// eslint-disable-next-line react-refresh/only-export-components
export const usePlayerProfile = usePlayerAvatar;
