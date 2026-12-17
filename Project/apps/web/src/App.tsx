import { useEffect, useRef, useState } from 'react';
import { Crown, FileInput, Globe, History, Moon, Scale, Sun, User, WifiOff } from 'lucide-react';
import { AccountModal } from './components/AccountModal';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { PieceStyleProvider, usePieceStyle } from './contexts/PieceStyleContext';
import { PlayerAvatarProvider, usePlayerProfile } from './contexts/PlayerAvatarContext';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { I18nProvider, useI18n } from './i18n/I18nContext';
import { apiClient } from './services/apiClient';
import {
  completeOpenAiOAuthCallback,
  completeOpenRouterPkceCallback,
  fetchAiCapabilities,
  hasPendingOpenAiOAuthPkce,
  hasPendingOpenRouterPkce,
} from './services/aiCoach';
import type { StoredGame } from './services/storage';
import { sharedResponseToStoredGame } from './services/syncService';
import { HistoryView } from './views/HistoryView';
import { ImportView } from './views/ImportView';
import { LicensesView } from './views/LicensesView';
import { OnlineView } from './views/OnlineView';
import { PlayView } from './views/PlayView';
import { ProfileView } from './views/ProfileView';
import { ReviewView } from './views/ReviewView';

type Tab = 'play' | 'online' | 'import' | 'history' | 'review' | 'profile' | 'licenses';

function AppShell() {
  const { t, locale, setLocale } = useI18n();
  const { theme, toggleTheme } = useTheme();
  const { pieceStyle, togglePieceStyle } = usePieceStyle();
  const { user, refreshUser } = useAuth();
  const { playerAvatarUrl, profile } = usePlayerProfile();
  const [tab, setTab] = useState<Tab>('play');
  const [activeReviewGame, setActiveReviewGame] = useState<StoredGame | null>(null);
  const [sharedReadOnly, setSharedReadOnly] = useState<boolean>(false);
  const [sharedLoadError, setSharedLoadError] = useState<string | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState<boolean>(false);
  const [resetPasswordToken, setResetPasswordToken] = useState<string | null>(null);
  const [verifyStatusMessage, setVerifyStatusMessage] = useState<string | null>(null);
  const [pendingPlayFen, setPendingPlayFen] = useState<string | null>(null);
  const [pendingRoomCode, setPendingRoomCode] = useState<string | null>(null);
  const [playGameActive, setPlayGameActive] = useState<boolean>(false);
  const [onlineMatchActive, setOnlineMatchActive] = useState<boolean>(false);
  const [playExitSignal, setPlayExitSignal] = useState<number>(0);
  const [onlineExitSignal, setOnlineExitSignal] = useState<number>(0);
  const [exitConfirmTarget, setExitConfirmTarget] = useState<Tab | null>(null);
  const [isOffline, setIsOffline] = useState<boolean>(
    typeof navigator !== 'undefined' ? !navigator.onLine : false,
  );

  const isInActiveGame =
    (tab === 'play' && playGameActive) || (tab === 'online' && onlineMatchActive);
  const isInActiveGameRef = useRef(isInActiveGame);
  isInActiveGameRef.current = isInActiveGame;
  const tabRef = useRef(tab);
  tabRef.current = tab;
  const guardPushedRef = useRef(false);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    if (isInActiveGame && !guardPushedRef.current) {
      window.history.pushState({ inGameGuard: true }, '');
      guardPushedRef.current = true;
    } else if (!isInActiveGame) {
      guardPushedRef.current = false;
    }
  }, [isInActiveGame]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const onPopState = () => {
      if (isInActiveGameRef.current) {
        window.history.pushState({ inGameGuard: true }, '');
        guardPushedRef.current = true;
        setExitConfirmTarget(tabRef.current);
      }
    };
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  const requestNavigation = (nextTab: Tab) => {
    if (isInActiveGame) {
      setExitConfirmTarget(nextTab);
      return;
    }
    setTab(nextTab);
  };

  const confirmLeaveGame = () => {
    const target = exitConfirmTarget;
    setExitConfirmTarget(null);
    if (!target) return;
    if (tab === 'play' && playGameActive) {
      setPlayExitSignal((n) => n + 1);
    }
    if (tab === 'online' && onlineMatchActive) {
      setOnlineExitSignal((n) => n + 1);
    }
    setTab(target);
  };

  useEffect(() => {
    const onOnline = () => setIsOffline(false);
    const onOffline = () => setIsOffline(true);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
    };
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') {
      return;
    }
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const oauthState = params.get('state');
    if (code && oauthState && hasPendingOpenAiOAuthPkce()) {
      void fetchAiCapabilities()
        .then((caps) => completeOpenAiOAuthCallback(code, oauthState, caps.openaiOAuth))
        .catch(() => undefined)
        .finally(() => {
          params.delete('code');
          params.delete('state');
          const cleanSearch = params.toString();
          const nextUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`;
          window.history.replaceState({}, '', nextUrl);
        });
    } else if (code && hasPendingOpenRouterPkce()) {
      void completeOpenRouterPkceCallback(code)
        .catch(() => undefined)
        .finally(() => {
          params.delete('code');
          const cleanSearch = params.toString();
          const nextUrl = `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`;
          window.history.replaceState({}, '', nextUrl);
        });
    }

    const verifyToken = params.get('verifyEmail');
    if (verifyToken) {
      params.delete('verifyEmail');
      const cleanSearch = params.toString();
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`,
      );
      void apiClient
        .verifyEmail(verifyToken)
        .then(async () => {
          setVerifyStatusMessage(t.account.verifySuccess);
          setAccountModalOpen(true);
          await refreshUser();
        })
        .catch(() => {
          setVerifyStatusMessage(t.account.verifyError);
          setAccountModalOpen(true);
        });
    }

    const resetToken = params.get('resetPassword');
    if (resetToken) {
      params.delete('resetPassword');
      const cleanSearch = params.toString();
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`,
      );
      setResetPasswordToken(resetToken);
      setAccountModalOpen(true);
    }

    const shareId = params.get('share');
    if (shareId) {
      void apiClient
        .getSharedReview(shareId)
        .then((shared) => {
          const game = sharedResponseToStoredGame(shared);
          setActiveReviewGame(game);
          setSharedReadOnly(true);
          setSharedLoadError(null);
          setTab('review');
        })
        .catch(() => {
          setSharedLoadError(t.review.sharedLoadError);
        });
    }

    const roomCode = params.get('room');
    if (roomCode) {
      params.delete('room');
      const cleanSearch = params.toString();
      window.history.replaceState(
        {},
        '',
        `${window.location.pathname}${cleanSearch ? `?${cleanSearch}` : ''}${window.location.hash}`,
      );
      setPendingRoomCode(roomCode);
      setTab('online');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const openReview = (game: StoredGame) => {
    setSharedReadOnly(false);
    setSharedLoadError(null);
    setActiveReviewGame(game);
    setTab('review');
  };

  const playFromFen = (fen: string) => {
    setPendingPlayFen(fen);
    setTab('play');
  };

  const navItems: { key: Exclude<Tab, 'review' | 'profile'>; label: string; icon: typeof Crown }[] = [
    { key: 'play', label: t.nav.play, icon: Crown },
    { key: 'online', label: t.nav.online, icon: Globe },
    { key: 'import', label: t.nav.import, icon: FileInput },
    { key: 'history', label: t.nav.history, icon: History },
    { key: 'licenses', label: t.nav.licenses, icon: Scale },
  ];

  const headerProfileLabel =
    profile.displayName.trim() || user?.displayName?.trim() || t.nav.profile;

  return (
    <div className="h-dvh w-full overflow-hidden flex flex-col bg-stone-100 text-stone-900 dark:bg-[#161512] dark:text-stone-100">
      <header className="shrink-0 z-40 border-b border-stone-300 dark:border-stone-800 bg-white/90 dark:bg-[#1b1916]/90 backdrop-blur">
        <div className="max-w-[1600px] mx-auto px-3 sm:px-5 h-12 flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={() => requestNavigation('play')}
            className="flex items-center gap-2 font-bold text-sm lg:text-lg tracking-tight whitespace-nowrap shrink-0 cursor-pointer"
          >
            <span className="w-7 h-7 rounded-lg bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Crown className="w-4 h-4" />
            </span>
            <span>{t.appName}</span>
          </button>

          <nav className="hidden md:flex items-center gap-0.5 lg:gap-1 shrink-0">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  data-testid={`nav-${item.key}`}
                  onClick={() => requestNavigation(item.key)}
                  className={`inline-flex items-center gap-1 lg:gap-1.5 px-2 lg:px-3 py-1.5 rounded-lg text-xs lg:text-sm font-medium whitespace-nowrap transition cursor-pointer ${
                    active
                      ? 'bg-emerald-600 text-white'
                      : 'text-stone-700 dark:text-stone-300 hover:bg-stone-200 dark:hover:bg-stone-800'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
            {isOffline && (
              <span
                title={t.offline.badge}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-xs font-medium whitespace-nowrap shrink-0"
              >
                <WifiOff className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden lg:inline">{t.offline.badge}</span>
              </span>
            )}
            <button
              type="button"
              data-testid="nav-profile"
              onClick={() => requestNavigation('profile')}
              className={`inline-flex items-center gap-1.5 px-2 lg:px-2.5 py-1 rounded-lg border text-xs font-semibold whitespace-nowrap shrink-0 transition cursor-pointer ${
                tab === 'profile'
                  ? 'border-emerald-500 bg-emerald-600 text-white'
                  : 'border-stone-300 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-800'
              }`}
            >
              {playerAvatarUrl ? (
                <img
                  src={playerAvatarUrl}
                  alt={headerProfileLabel}
                  className="w-5 h-5 rounded-sm object-cover shrink-0"
                />
              ) : (
                <User
                  className={`w-3.5 h-3.5 shrink-0 ${
                    tab === 'profile' ? 'text-white' : 'text-emerald-500'
                  }`}
                />
              )}
              <span className="max-w-[96px] truncate">{headerProfileLabel}</span>
            </button>
            <button
              type="button"
              data-testid="piece-style-toggle-btn"
              onClick={togglePieceStyle}
              title={t.pieceStyle.label}
              className="hidden sm:inline-flex items-center px-2 lg:px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-800 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {t.pieceStyle[pieceStyle]}
            </button>
            <button
              type="button"
              data-testid="lang-toggle-btn"
              onClick={() => setLocale(locale === 'pt-BR' ? 'en' : 'pt-BR')}
              className="px-2 lg:px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-800 text-xs font-semibold whitespace-nowrap shrink-0 cursor-pointer"
            >
              {locale === 'pt-BR' ? 'PT-BR' : 'EN'}
            </button>
            <button
              type="button"
              data-testid="theme-toggle-btn"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? t.theme.toLight : t.theme.toDark}
              className="p-2 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-200 dark:hover:bg-stone-800 cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile nav bar (hidden while a match/game is active) */}
        {!isInActiveGame && (
          <nav className="md:hidden grid grid-cols-5 border-t border-stone-200 dark:border-stone-800">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => requestNavigation(item.key)}
                  className={`flex flex-col items-center justify-center py-1.5 text-[11px] font-medium cursor-pointer ${
                    active
                      ? 'text-emerald-600 dark:text-emerald-400 bg-emerald-500/10'
                      : 'text-stone-600 dark:text-stone-400'
                  }`}
                >
                  <Icon className="w-4 h-4 mb-0.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        )}
      </header>

      <main className="flex-1 min-h-0 max-w-[1600px] w-full mx-auto px-0 sm:px-4 py-2 overflow-hidden flex flex-col">
        {sharedLoadError && (
          <div className="mx-2 sm:mx-0 mb-2 rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
            {sharedLoadError}
          </div>
        )}
        {tab === 'play' && (
          <PlayView
            initialFen={pendingPlayFen}
            onConsumeInitialFen={() => setPendingPlayFen(null)}
            onOpenReview={openReview}
            onGameActiveChange={setPlayGameActive}
            exitSignal={playExitSignal}
          />
        )}
        {tab === 'online' && (
          <OnlineView
            initialRoomCode={pendingRoomCode}
            onConsumeInitialRoomCode={() => setPendingRoomCode(null)}
            onOpenReview={openReview}
            onOpenAccountModal={() => setAccountModalOpen(true)}
            onMatchActiveChange={setOnlineMatchActive}
            exitSignal={onlineExitSignal}
          />
        )}
        {tab === 'import' && (
          <div className="flex-1 min-h-0 overflow-hidden flex flex-col px-2 sm:px-0">
            <ImportView onOpenReview={openReview} onPlayFromFen={playFromFen} />
          </div>
        )}
        {tab === 'history' && (
          <div className="flex-1 min-h-0 overflow-hidden flex flex-col px-2 sm:px-0">
            <HistoryView onOpenReview={openReview} />
          </div>
        )}
        {tab === 'review' && activeReviewGame && (
          <ReviewView
            game={activeReviewGame}
            readOnlyShared={sharedReadOnly}
            onGameUpdated={(updated) => setActiveReviewGame(updated)}
          />
        )}
        {tab === 'profile' && (
          <div className="flex-1 min-h-0 overflow-hidden flex flex-col px-2 sm:px-0">
            <ProfileView onOpenAccountModal={() => setAccountModalOpen(true)} />
          </div>
        )}
        {tab === 'licenses' && (
          <div className="flex-1 min-h-0 overflow-hidden flex flex-col px-2 sm:px-0">
            <LicensesView />
          </div>
        )}
      </main>
      <AccountModal
        open={accountModalOpen}
        onClose={() => {
          setAccountModalOpen(false);
          setVerifyStatusMessage(null);
        }}
        resetPasswordToken={resetPasswordToken}
        verifyStatusMessage={verifyStatusMessage}
        onClearResetToken={() => setResetPasswordToken(null)}
      />

      {exitConfirmTarget && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4"
          onClick={() => setExitConfirmTarget(null)}
        >
          <div
            data-testid="leave-game-modal"
            className="w-full max-w-sm rounded-2xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-5 space-y-4 shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="space-y-1">
              <h3 className="text-base font-bold text-stone-900 dark:text-stone-100">
                {t.nav.leaveGameTitle}
              </h3>
              <p className="text-sm text-stone-600 dark:text-stone-400">
                {t.nav.leaveGameBody}
              </p>
            </div>
            <div className="flex items-center justify-end gap-2">
              <button
                type="button"
                data-testid="stay-in-game-btn"
                onClick={() => setExitConfirmTarget(null)}
                className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs sm:text-sm font-medium cursor-pointer"
              >
                {t.nav.stayInGame}
              </button>
              <button
                type="button"
                data-testid="confirm-leave-game-btn"
                onClick={confirmLeaveGame}
                className="px-3.5 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                {t.nav.leaveGameConfirm}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ThemeProvider>
      <PieceStyleProvider>
        <PlayerAvatarProvider>
          <I18nProvider>
            <AuthProvider>
              <AppShell />
            </AuthProvider>
          </I18nProvider>
        </PlayerAvatarProvider>
      </PieceStyleProvider>
    </ThemeProvider>
  );
}
