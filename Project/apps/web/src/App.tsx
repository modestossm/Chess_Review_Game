import { useEffect, useRef, useState } from 'react';
import { Crown, FileInput, Globe, History, Moon, Scale, Sun, User, WifiOff } from 'lucide-react';
import { AccountModal } from './components/AccountModal';
import { Avatar, Banner, Button, Modal } from './components/ui';
import { AuthProvider, useAuth } from './contexts/AuthContext';
import { PieceStyleProvider, usePieceStyle } from './contexts/PieceStyleContext';
import { PlayerAvatarProvider, usePlayerProfile } from './contexts/PlayerAvatarContext';
import { ThemeProvider, useTheme } from './contexts/ThemeContext';
import { useAppBootParams } from './hooks/useAppBootParams';
import { I18nProvider, useI18n } from './i18n/I18nContext';
import { apiClient } from './services/apiClient';
import type { StoredGame } from './services/storage';
import { sharedResponseToStoredGame } from './services/syncService';
import { resolvePlayerDisplayName } from './utils/chessDisplay';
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
  const [reviewReturnTab, setReviewReturnTab] = useState<Tab>('history');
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

  useAppBootParams({
    onVerifyEmail: (verifyToken) => {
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
    },
    onResetPassword: (resetToken) => {
      setResetPasswordToken(resetToken);
      setAccountModalOpen(true);
    },
    onSharedReviewLoaded: (shared) => {
      setActiveReviewGame(sharedResponseToStoredGame(shared));
      setSharedReadOnly(true);
      setSharedLoadError(null);
      setReviewReturnTab('history');
      setTab('review');
    },
    onSharedReviewError: () => {
      setSharedLoadError(t.review.sharedLoadError);
    },
    onJoinRoom: (roomCode) => {
      setPendingRoomCode(roomCode);
      setTab('online');
    },
  });

  const openReview = (game: StoredGame) => {
    setSharedReadOnly(false);
    setSharedLoadError(null);
    setActiveReviewGame(game);
    if (tab !== 'review') {
      setReviewReturnTab(tab);
    }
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

  const headerProfileLabel = resolvePlayerDisplayName(
    profile.displayName,
    user?.displayName,
    t.nav.profile,
  );

  const isMobileReviewFullScreen = tab === 'review';

  return (
    <div className="h-dvh w-full overflow-hidden flex flex-col bg-surface-canvas text-stone-900 dark:text-stone-100">
      <header
        className={`shrink-0 z-40 border-b border-line-subtle bg-surface-card/95 backdrop-blur ${
          isMobileReviewFullScreen ? 'hidden lg:block' : ''
        }`}
      >
        <div
          className={`max-w-[1600px] mx-auto px-2.5 sm:px-5 flex items-center justify-between gap-1.5 sm:gap-2 ${
            isInActiveGame ? 'h-10 sm:h-12' : 'h-11 sm:h-12'
          }`}
        >
          <button
            type="button"
            onClick={() => requestNavigation('play')}
            className="min-w-0 flex items-center gap-1.5 sm:gap-2 font-semibold text-[13px] sm:text-sm lg:text-base tracking-tight whitespace-nowrap cursor-pointer"
          >
            <span className="w-6 h-6 sm:w-7 sm:h-7 rounded-lg bg-emerald-700 dark:bg-emerald-600 text-white flex items-center justify-center shrink-0">
              <Crown className="w-3.5 h-3.5 sm:w-4 sm:h-4" />
            </span>
            <span className="truncate">{t.appName}</span>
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
                  className={`inline-flex items-center gap-1.5 px-2.5 lg:px-3 py-1.5 rounded-lg text-xs lg:text-sm font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-emerald-700 dark:bg-emerald-600 text-white'
                      : 'text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-surface-inset'
                  }`}
                >
                  <Icon className="w-3.5 h-3.5 lg:w-4 lg:h-4 shrink-0" />
                  {item.label}
                </button>
              );
            })}
          </nav>

          <div className="flex items-center gap-1 lg:gap-1.5 shrink-0">
            {isOffline && (
              <span
                title={t.offline.badge}
                className="inline-flex items-center gap-1 px-2 py-1 rounded-md border border-amber-500/30 bg-amber-500/8 text-amber-700 dark:text-amber-400 text-xs font-medium whitespace-nowrap shrink-0"
              >
                <WifiOff className="w-3.5 h-3.5 shrink-0" />
                <span className="hidden lg:inline">{t.offline.badge}</span>
              </span>
            )}
            <button
              type="button"
              data-testid="nav-profile"
              onClick={() => requestNavigation('profile')}
              className={`inline-flex items-center gap-1 sm:gap-1.5 px-1.5 sm:px-2 lg:px-2.5 py-1 rounded-lg border text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer ${
                tab === 'profile'
                  ? 'border-emerald-600 bg-emerald-700 dark:bg-emerald-600 text-white'
                  : 'border-line-subtle bg-surface-subtle hover:bg-surface-inset text-stone-800 dark:text-stone-200'
              }`}
            >
              {playerAvatarUrl ? (
                <Avatar name={headerProfileLabel} src={playerAvatarUrl} size="xs" />
              ) : (
                <User
                  className={`w-3.5 h-3.5 shrink-0 ${
                    tab === 'profile' ? 'text-white' : 'text-emerald-600 dark:text-emerald-400'
                  }`}
                />
              )}
              <span className="max-w-[64px] sm:max-w-[96px] truncate">{headerProfileLabel}</span>
            </button>
            <button
              type="button"
              data-testid="piece-style-toggle-btn"
              onClick={togglePieceStyle}
              title={t.pieceStyle.label}
              className="hidden sm:inline-flex items-center px-2 py-1.5 rounded-lg text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-surface-inset text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {t.pieceStyle[pieceStyle]}
            </button>
            <button
              type="button"
              data-testid="lang-toggle-btn"
              onClick={() => setLocale(locale === 'pt-BR' ? 'en' : 'pt-BR')}
              className="px-1.5 sm:px-2 py-1.5 rounded-lg text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-surface-inset text-xs font-medium whitespace-nowrap shrink-0 transition-colors cursor-pointer"
            >
              {locale === 'pt-BR' ? (
                <>
                  <span className="min-[390px]:hidden">PT</span>
                  <span className="hidden min-[390px]:inline">PT-BR</span>
                </>
              ) : (
                'EN'
              )}
            </button>
            <button
              type="button"
              data-testid="theme-toggle-btn"
              onClick={toggleTheme}
              aria-label={theme === 'dark' ? t.theme.toLight : t.theme.toDark}
              className="p-1.5 sm:p-2 rounded-lg text-stone-600 dark:text-stone-300 hover:text-stone-900 dark:hover:text-stone-100 hover:bg-surface-inset transition-colors cursor-pointer"
            >
              {theme === 'dark' ? <Sun className="w-4 h-4" /> : <Moon className="w-4 h-4" />}
            </button>
          </div>
        </div>

        {/* Mobile nav bar (hidden while a match/game is active) */}
        {!isInActiveGame && (
          <nav className="md:hidden grid grid-cols-5 border-t border-line-subtle">
            {navItems.map((item) => {
              const Icon = item.icon;
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => requestNavigation(item.key)}
                  className={`flex flex-col items-center justify-center py-1.5 [@media(max-height:700px)]:py-1 text-[10px] sm:text-[11px] font-medium transition-colors cursor-pointer ${
                    active
                      ? 'text-emerald-700 dark:text-emerald-400 bg-emerald-500/8'
                      : 'text-stone-500 dark:text-stone-400'
                  }`}
                >
                  <Icon className="w-4 h-4 [@media(max-height:700px)]:w-3.5 [@media(max-height:700px)]:h-3.5 mb-0.5" />
                  {item.label}
                </button>
              );
            })}
          </nav>
        )}
      </header>

      <main
        className={`flex-1 min-h-0 max-w-[1600px] w-full mx-auto px-0 sm:px-4 overflow-hidden flex flex-col ${
          isMobileReviewFullScreen ? 'py-0 lg:py-2' : 'py-1 sm:py-2'
        }`}
      >
        {sharedLoadError && (
          <Banner tone="error" className="mx-2 sm:mx-0 mb-2">
            {sharedLoadError}
          </Banner>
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
            onBack={() => setTab(reviewReturnTab)}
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

      <Modal
        open={Boolean(exitConfirmTarget)}
        onClose={() => setExitConfirmTarget(null)}
        title={t.nav.leaveGameTitle}
        size="sm"
        testId="leave-game-modal"
        closeLabel={t.nav.stayInGame}
      >
        <div className="space-y-4">
          <p className="text-sm text-stone-600 dark:text-stone-400">{t.nav.leaveGameBody}</p>
          <div className="flex items-center justify-end gap-2">
            <Button
              variant="secondary"
              data-testid="stay-in-game-btn"
              onClick={() => setExitConfirmTarget(null)}
            >
              {t.nav.stayInGame}
            </Button>
            <Button
              variant="danger"
              data-testid="confirm-leave-game-btn"
              onClick={confirmLeaveGame}
            >
              {t.nav.leaveGameConfirm}
            </Button>
          </div>
        </div>
      </Modal>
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
