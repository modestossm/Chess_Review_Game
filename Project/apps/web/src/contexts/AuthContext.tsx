import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';
import { apiClient, type ApiUser } from '../services/apiClient';
import { importLocalGamesToServer, pullGamesFromServer } from '../services/syncService';

interface AuthContextValue {
  user: ApiUser | null;
  loading: boolean;
  syncing: boolean;
  lastSyncError: string | null;
  login: (email: string, password: string) => Promise<void>;
  register: (email: string, password: string, displayName: string) => Promise<void>;
  logout: () => Promise<void>;
  refreshUser: () => Promise<void>;
  updateDisplayName: (displayName: string) => Promise<void>;
  syncNow: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<ApiUser | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [lastSyncError, setLastSyncError] = useState<string | null>(null);

  const syncNow = useCallback(async () => {
    setSyncing(true);
    setLastSyncError(null);
    try {
      await importLocalGamesToServer();
      await pullGamesFromServer();
    } catch (err) {
      setLastSyncError((err as Error)?.message ?? 'Sync failed');
    } finally {
      setSyncing(false);
    }
  }, []);

  const refreshUser = useCallback(async () => {
    try {
      const { user: current } = await apiClient.getMe();
      setUser(current);
    } catch {
      setUser(null);
    }
  }, []);

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { user: current } = await apiClient.getMe();
        if (active) {
          setUser(current);
        }
      } catch {
        if (active) {
          setUser(null);
        }
      } finally {
        if (active) {
          setLoading(false);
        }
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  const login = useCallback(
    async (email: string, password: string) => {
      const res = await apiClient.login({ email, password });
      setUser(res.user);
      await syncNow();
    },
    [syncNow],
  );

  const register = useCallback(
    async (email: string, password: string, displayName: string) => {
      const res = await apiClient.register({ email, password, displayName });
      setUser(res.user);
      await syncNow();
    },
    [syncNow],
  );

  const logout = useCallback(async () => {
    try {
      await apiClient.logout();
    } finally {
      setUser(null);
    }
  }, []);

  const updateDisplayName = useCallback(async (displayName: string) => {
    const res = await apiClient.updateMe(displayName);
    setUser(res.user);
  }, []);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      loading,
      syncing,
      lastSyncError,
      login,
      register,
      logout,
      refreshUser,
      updateDisplayName,
      syncNow,
    }),
    [user, loading, syncing, lastSyncError, login, register, logout, refreshUser, updateDisplayName, syncNow],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

// eslint-disable-next-line react-refresh/only-export-components
export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
