import { useEffect, useState, type FormEvent } from 'react';
import { CheckCircle2, Cloud, LogOut, MailWarning, RefreshCw, User } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { usePlayerProfile } from '../contexts/PlayerAvatarContext';
import { useI18n } from '../i18n/I18nContext';
import { apiClient, ApiError, type ApiGameStats } from '../services/apiClient';
import { AccountStatsGrid } from './AccountStatsGrid';
import { Banner, Button, Modal, SegmentedControl } from './ui';

interface AccountModalProps {
  open: boolean;
  onClose: () => void;
  resetPasswordToken?: string | null;
  verifyStatusMessage?: string | null;
  onClearResetToken?: () => void;
}

type GuestViewMode = 'login' | 'register' | 'forgot' | 'reset';

const inputClass =
  'w-full rounded-lg border border-line-strong bg-surface-subtle px-3 py-2 text-sm text-stone-900 dark:text-stone-100';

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
  const { updateProfile } = usePlayerProfile();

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
      setError(err instanceof ApiError ? err.message : t.account.requestFailed);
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
      setError(err instanceof ApiError ? err.message : t.account.requestFailed);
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
      setError(err instanceof ApiError ? err.message : t.account.requestFailed);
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
      const trimmed = profileNameInput.trim();
      await updateDisplayName(trimmed);
      updateProfile({ displayName: trimmed });
      setInfo(t.account.profileSaved);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : t.account.requestFailed);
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
      setError(err instanceof ApiError ? err.message : t.account.requestFailed);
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
    <Modal
      open={open}
      onClose={onClose}
      size="md"
      testId="account-modal"
      closeLabel={t.account.close}
      title={
        <span className="inline-flex items-center gap-2">
          <User className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0" />
          <span>{user ? t.account.modalTitleSignedIn : t.account.modalTitleGuest}</span>
        </span>
      }
    >
      <div className="space-y-4">
        {info && <Banner tone="success">{info}</Banner>}
        {(error || lastSyncError) && <Banner tone="error">{error ?? lastSyncError}</Banner>}

        {!user ? (
          <>
            <p className="text-xs text-stone-600 dark:text-stone-400">{t.account.guestHint}</p>

            {(mode === 'login' || mode === 'register') && (
              <>
                <SegmentedControl
                  fullWidth
                  value={mode}
                  onChange={(next) => {
                    setMode(next);
                    setError(null);
                  }}
                  options={[
                    { value: 'login', label: t.account.tabLogin },
                    { value: 'register', label: t.account.tabRegister },
                  ]}
                />

                <form onSubmit={handleLoginOrRegister} className="space-y-3">
                  {mode === 'register' && (
                    <div>
                      <label className="block text-xs font-medium text-stone-600 dark:text-stone-300 mb-1">
                        {t.account.displayNameLabel}
                      </label>
                      <input
                        type="text"
                        required
                        minLength={2}
                        maxLength={60}
                        value={displayName}
                        onChange={(e) => setDisplayName(e.target.value)}
                        className={inputClass}
                      />
                    </div>
                  )}

                  <div>
                    <label className="block text-xs font-medium text-stone-600 dark:text-stone-300 mb-1">
                      {t.account.emailLabel}
                    </label>
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      className={inputClass}
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-medium text-stone-600 dark:text-stone-300 mb-1">
                      {t.account.passwordLabel}
                    </label>
                    <input
                      type="password"
                      required
                      minLength={mode === 'register' ? 8 : 1}
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                      className={inputClass}
                    />
                  </div>

                  <Button
                    type="submit"
                    variant="primary"
                    size="md"
                    disabled={busy || syncing}
                    className="w-full"
                  >
                    {mode === 'login' ? t.account.loginBtn : t.account.registerBtn}
                  </Button>

                  {mode === 'login' && (
                    <button
                      type="button"
                      onClick={() => {
                        setMode('forgot');
                        setError(null);
                        setInfo(null);
                      }}
                      className="block w-full text-center text-xs text-stone-500 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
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
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-300 mb-1">
                    {t.account.emailLabel}
                  </label>
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <Button type="submit" variant="primary" size="md" disabled={busy} className="w-full">
                  {t.account.sendResetBtn}
                </Button>
                <button
                  type="button"
                  onClick={() => setMode('login')}
                  className="block w-full text-center text-xs text-stone-500 hover:text-emerald-600 dark:hover:text-emerald-400 cursor-pointer"
                >
                  {t.account.backToLogin}
                </button>
              </form>
            )}

            {mode === 'reset' && (
              <form onSubmit={handleReset} className="space-y-3">
                <h3 className="text-sm font-semibold">{t.account.resetTitle}</h3>
                <div>
                  <label className="block text-xs font-medium text-stone-600 dark:text-stone-300 mb-1">
                    {t.account.newPasswordLabel}
                  </label>
                  <input
                    type="password"
                    required
                    minLength={8}
                    value={newPassword}
                    onChange={(e) => setNewPassword(e.target.value)}
                    className={inputClass}
                  />
                </div>
                <Button type="submit" variant="primary" size="md" disabled={busy} className="w-full">
                  {t.account.resetBtn}
                </Button>
              </form>
            )}
          </>
        ) : (
          <div className="space-y-4">
            <div className="rounded-lg border border-line-subtle bg-surface-subtle p-3.5 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-sm font-semibold truncate">{user.displayName}</span>
                {user.emailVerifiedAt ? (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-400 text-[11px] font-medium">
                    <CheckCircle2 className="w-3 h-3" />
                    {t.account.verifiedBadge}
                  </span>
                ) : (
                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-amber-500/10 text-amber-700 dark:text-amber-400 text-[11px] font-medium">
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
                className="flex-1 min-w-0 rounded-lg border border-line-strong bg-surface-subtle px-3 py-1.5 text-sm"
              />
              <Button type="submit" variant="secondary" disabled={busy}>
                {t.account.saveProfileBtn}
              </Button>
            </form>

            {stats && (
              <div className="space-y-2">
                <p className="text-[11px] font-semibold text-stone-500 dark:text-stone-400 uppercase tracking-wider">
                  {t.account.statsTitle}
                </p>
                <AccountStatsGrid stats={stats} />
              </div>
            )}

            <div className="flex items-center justify-between gap-2 pt-1">
              <Button variant="primary" disabled={syncing} onClick={handleSyncNow}>
                {syncing ? (
                  <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                ) : (
                  <Cloud className="w-3.5 h-3.5" />
                )}
                {syncing ? t.account.syncing : t.account.syncNowBtn}
              </Button>
              <Button
                variant="secondary"
                onClick={() => void logout()}
                className="hover:border-rose-500/40 hover:text-rose-600 dark:hover:text-rose-400"
              >
                <LogOut className="w-3.5 h-3.5" />
                {t.account.logoutBtn}
              </Button>
            </div>
          </div>
        )}
      </div>
    </Modal>
  );
}
