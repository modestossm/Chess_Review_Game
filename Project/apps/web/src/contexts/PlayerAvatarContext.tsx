import {
  createContext,
  useCallback,
  useContext,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import {
  encodeAvatarImageFile,
  loadPlayerAvatar,
  loadPlayerProfile,
  normalizePlayerProfile,
  savePlayerAvatar,
  savePlayerProfile,
  type PlayerProfile,
} from '../services/playerAvatar';

interface PlayerProfileContextValue {
  playerAvatarUrl: string | null;
  setPlayerAvatarFromFile: (file: File) => Promise<void>;
  clearPlayerAvatar: () => void;
  profile: PlayerProfile;
  updateProfile: (patch: Partial<PlayerProfile>) => void;
}

const PlayerProfileContext = createContext<PlayerProfileContextValue | undefined>(undefined);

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
      const next = normalizePlayerProfile({ ...prev, ...patch });
      savePlayerProfile(next);
      return next;
    });
  }, []);

  const value = useMemo<PlayerProfileContextValue>(
    () => ({
      playerAvatarUrl,
      setPlayerAvatarFromFile,
      clearPlayerAvatar,
      profile,
      updateProfile,
    }),
    [playerAvatarUrl, setPlayerAvatarFromFile, clearPlayerAvatar, profile, updateProfile],
  );

  return <PlayerProfileContext.Provider value={value}>{children}</PlayerProfileContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function usePlayerProfile(): PlayerProfileContextValue {
  const ctx = useContext(PlayerProfileContext);
  if (!ctx) {
    throw new Error('usePlayerProfile must be used within PlayerAvatarProvider');
  }
  return ctx;
}
