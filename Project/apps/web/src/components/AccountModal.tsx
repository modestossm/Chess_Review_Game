import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Cloud, LogOut, MailWarning, RefreshCw, User, X } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { apiClient, ApiError, type ApiGameStats } from '../services/apiClient';

interface AccountModalProps {
  open: boolean;
  onClose: () => void;
  resetPasswordToken?: string | null;
  verifyStatusMessage?: string | null;
  onClearResetToken?: () => void;
}

type GuestViewMode = 'login' | 'register' | 'forgot' | 'reset';

export function AccountModal({
  open,
  onClose,
  resetPasswordToken,
  verifyStatusMessage,
  onClearResetToken,
}: AccountModalProps) {
  const { t } = useI18n();
  const { user, syncing, lastSyncError, login, register, logout, updateDisplayName, syncNow } =
    useAuth();

  const [mode, setMode] = useState<GuestViewMode>(resetPasswordToken ? 'reset' : 'login');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [info, setInfo] = useState<string | null>(verifyStatusMessage ?? null);
  const [stats, setStats] = useState<ApiGameStats | null>(null);
  const [profileNameInput, setProfileNameInput] = useState('');

  useEffect(() => {
    if (resetPasswordToken) {
      setMode('reset');
    }
  }, [resetPasswordToken]);

  useEffect(() => {
    if (verifyStatusMessage) {
      setInfo(verifyStatusMessage);
    }
  }, [verifyStatusMessage]);

  useEffect(() => {
    if (!open || !user) {
      return;
    }
    setProfileNameInput(user.displayName);
    let active = true;
    apiClient
      .getStats()
      .then((res) => {
        if (active) setStats(res.stats);
      })
      .catch(() => {
        if (active) setStats(null);
      });
    return () => {
      active = false;
    };
  }, [open, user]);

  if (!open) {
    return null;
  }

  const handleLoginOrRegister = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      if (mode === 'login') {
        await login(email.trim(), password);
      } else {
        await register(email.trim(), password, displayName.trim());
      }
      setPassword('');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  };

  const handleForgot = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      await apiClient.forgotPassword(email.trim());
      setInfo(t.account.forgotSent);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  };

  const handleReset = async (e: FormEvent) => {
    e.preventDefault();
    if (!resetPasswordToken) return;
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      await apiClient.resetPassword(resetPasswordToken, newPassword);
      setInfo(t.account.resetDone);
      setNewPassword('');
      onClearResetToken?.();
      setMode('login');
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      await updateDisplayName(profileNameInput.trim());
      setInfo(t.account.profileSaved);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  };

  const handleResendVerification = async () => {
    setError(null);
    setInfo(null);
    setBusy(true);
    try {
      await apiClient.resendVerification();
      setInfo(t.account.verificationResent);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : 'Request failed');
    } finally {
      setBusy(false);
    }
  };

  const handleSyncNow = async () => {
    setError(null);
    await syncNow();
    try {
      const res = await apiClient.getStats();
      setStats(res.stats);
    } catch {
      // ignore stats refresh error
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 p-4 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      data-testid="account-modal"
    >
      <div className="w-full max-w-md rounded-2xl border border-stone-300 dark:border-stone-700 bg-white dark:bg-[#1f1d1a] shadow-2xl overflow-hidden">
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-stone-200 dark:border-stone-800">
          <div className="flex items-center gap-2 font-bold text-base">
            <User className="w-4 h-4 text-emerald-500" />
            <span>{user ? t.account.modalTitleSignedIn : t.account.modalTitleGuest}</span>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={t.account.close}
            className="p-1.5 rounded-lg hover:bg-stone-200 dark:hover:bg-stone-800 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 space-y-4">
          {info && (
            <div className="rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs text-emerald-700 dark:text-emerald-300">
              {info}
            </div>
          )}

          {(error || lastSyncError) && (
            <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-3 py-2 text-xs text-red-600 dark:text-red-400">
              {error ?? lastSyncError}
            </div>
          )}

          {!user ? (
            <>
              <p className="text-xs text-stone-600 dark:text-stone-400">{t.account.guestHint}</p>

              {(mode === 'login' || mode === 'register') && (
                <>
                  <div className="grid grid-cols-2 gap-1 rounded-xl bg-stone-100 dark:bg-stone-900 p-1">
                    <button
                      type="button"
                      onClick={() => {
                        setMode('login');
                        setError(null);
                      }}
                      className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        mode === 'login'
                          ? 'bg-white dark:bg-[#2a2723] shadow-sm'
                          : 'text-stone-500'
                      }`}
                    >
                      {t.account.tabLogin}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setMode('register');
                        setError(null);
                      }}
                      className={`py-1.5 rounded-lg text-xs font-semibold cursor-pointer ${
                        mode === 'register'
                          ? 'bg-white dark:bg-[#2a2723] shadow-sm'
                          : 'text-stone-500'
                      }`}
                    >
                      {t.account.tabRegister}
                    </button>
                  </div>

                  <form onSubmit={handleLoginOrRegister} className="space-y-3">
                    {mode === 'register' && (
                      <div>
                        <label className="block text-xs font-medium mb-1">
                          {t.account.displayNameLabel}
                        </label>
                        <input
                          type="text"
                          required
                          minLength={2}
                          maxLength={60}
                          value={displayName}
                          onChange={(e) => setDisplayName(e.target.value)}
                          className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 py-2 text-sm"
                        />
                      </div>
                    )}

                    <div>
                      <label className="block text-xs font-medium mb-1">
                        {t.account.emailLabel}
                      </label>
                      <input
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 py-2 text-sm"
                      />
                    </div>

                    <div>
                      <label className="block text-xs font-medium mb-1">
                        {t.account.passwordLabel}
                      </label>
                      <input
                        type="password"
                        required
                        minLength={mode === 'register' ? 8 : 1}
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 py-2 text-sm"
                      />
                    </div>

                    <button
                      type="submit"
                      disabled={busy || syncing}
                      className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                    >
                      {mode === 'login' ? t.account.loginBtn : t.account.registerBtn}
                    </button>

                    {mode === 'login' && (
                      <button
                        type="button"
                        onClick={() => {
                          setMode('forgot');
                          setError(null);
                          setInfo(null);
                        }}
                        className="block w-full text-center text-xs text-stone-500 hover:text-emerald-500 cursor-pointer"
                      >
                        {t.account.forgotLink}
                      </button>
                    )}
                  </form>
                </>
              )}

              {mode === 'forgot' && (
                <form onSubmit={handleForgot} className="space-y-3">
                  <h3 className="text-sm font-semibold">{t.account.forgotTitle}</h3>
                  <div>
                    <label className="block text-xs font-medium mb-1">
                      {t.account.emailLabel}
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 py-2 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                  >
                    {t.account.sendResetBtn}
                  </button>
                  <button
                    type="button"
                    onClick={() => setMode('login')}
                    className="block w-full text-center text-xs text-stone-500 hover:text-emerald-500 cursor-pointer"
                  >
                    {t.account.backToLogin}
                  </button>
                </form>
              )}

              {mode === 'reset' && (
                <form onSubmit={handleReset} className="space-y-3">
                  <h3 className="text-sm font-semibold">{t.account.resetTitle}</h3>
                  <div>
                    <label className="block text-xs font-medium mb-1">
                      {t.account.newPasswordLabel}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={8}
                      value={newPassword}
                      onChange={(e) => setNewPassword(e.target.value)}
                      className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 py-2 text-sm"
                    />
                  </div>
                  <button
                    type="submit"
                    disabled={busy}
                    className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
                  >
                    {t.account.resetBtn}
                  </button>
                </form>
              )}
            </>
          ) : (
            <div className="space-y-4">
              <div className="rounded-xl border border-stone-200 dark:border-stone-800 p-3.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-bold truncate">{user.displayName}</span>
                  {user.emailVerifiedAt ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 text-[11px] font-medium">
                      <CheckCircle2 className="w-3 h-3" />
                      {t.account.verifiedBadge}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-500/15 text-amber-600 dark:text-amber-400 text-[11px] font-medium">
                      <MailWarning className="w-3 h-3" />
                      {t.account.unverifiedBadge}
                    </span>
                  )}
                </div>
                <p className="text-xs text-stone-500 dark:text-stone-400 truncate">{user.email}</p>
                {!user.emailVerifiedAt && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleResendVerification}
                    className="text-xs text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                  >
                    {t.account.resendVerificationBtn}
                  </button>
                )}
              </div>

              <form onSubmit={handleSaveProfile} className="flex gap-2">
                <input
                  type="text"
                  required
                  minLength={2}
                  maxLength={60}
                  value={profileNameInput}
                  onChange={(e) => setProfileNameInput(e.target.value)}
                  className="flex-1 min-w-0 rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 py-1.5 text-sm"
                />
                <button
                  type="submit"
                  disabled={busy}
                  className="px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-semibold cursor-pointer"
                >
                  {t.account.saveProfileBtn}
                </button>
              </form>

              {stats && (
                <div className="rounded-xl border border-stone-200 dark:border-stone-800 p-3.5 space-y-2">
                  <p className="text-xs font-semibold text-stone-500 uppercase tracking-wider">
                    {t.account.statsTitle}
                  </p>
                  <div className="grid grid-cols-5 gap-1.5 text-center">
                    <div className="rounded-lg bg-stone-100 dark:bg-stone-900 p-2">
                      <div className="text-sm font-bold">{stats.totalGames}</div>
                      <div className="text-[10px] text-stone-500">{t.account.statsGames}</div>
                    </div>
                    <div className="rounded-lg bg-stone-100 dark:bg-stone-900 p-2">
                      <div className="text-sm font-bold">{stats.reviewedGames}</div>
                      <div className="text-[10px] text-stone-500">{t.account.statsReviewed}</div>
                    </div>
                    <div className="rounded-lg bg-emerald-500/10 p-2">
                      <div className="text-sm font-bold text-emerald-600 dark:text-emerald-400">
                        {stats.wins}
                      </div>
                      <div className="text-[10px] text-stone-500">{t.account.statsWins}</div>
                    </div>
                    <div className="rounded-lg bg-red-500/10 p-2">
                      <div className="text-sm font-bold text-red-600 dark:text-red-400">
                        {stats.losses}
                      </div>
                      <div className="text-[10px] text-stone-500">{t.account.statsLosses}</div>
                    </div>
                    <div className="rounded-lg bg-stone-100 dark:bg-stone-900 p-2">
                      <div className="text-sm font-bold">{stats.draws}</div>
                      <div className="text-[10px] text-stone-500">{t.account.statsDraws}</div>
                    </div>
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  disabled={syncing}
                  onClick={handleSyncNow}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  {syncing ? (
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Cloud className="w-3.5 h-3.5" />
                  )}
                  {syncing ? t.account.syncing : t.account.syncNowBtn}
                </button>
                <button
                  type="button"
                  onClick={() => void logout()}
                  className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-red-500/10 hover:text-red-500 text-xs font-semibold cursor-pointer"
                >
                  <LogOut className="w-3.5 h-3.5" />
                  {t.account.logoutBtn}
                </button>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
