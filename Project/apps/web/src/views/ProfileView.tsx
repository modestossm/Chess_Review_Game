import { useEffect, useRef, useState, type FormEvent } from 'react';
import {
  BookOpen,
  Camera,
  CheckCircle2,
  Globe,
  MailWarning,
  MapPin,
  Moon,
  RefreshCw,
  Save,
  Sun,
  Trash2,
  User,
} from 'lucide-react';
import { ChessPieceSvg } from '../components/ChessPieces';
import { useAuth } from '../contexts/AuthContext';
import { usePieceStyle, type PieceStyle } from '../contexts/PieceStyleContext';
import { usePlayerProfile } from '../contexts/PlayerAvatarContext';
import { useTheme } from '../contexts/ThemeContext';
import { useI18n } from '../i18n/I18nContext';
import { apiClient, type ApiGameStats } from '../services/apiClient';
import { listGames } from '../services/storage';

interface ProfileViewProps {
  onOpenAccountModal: () => void;
}

export function ProfileView({ onOpenAccountModal }: ProfileViewProps) {
  const { t, locale, setLocale } = useI18n();
  const { theme, toggleTheme } = useTheme();
  const { pieceStyle, setPieceStyle } = usePieceStyle();
  const { user, syncing, syncNow, updateDisplayName } = useAuth();
  const {
    playerAvatarUrl,
    setPlayerAvatarFromFile,
    clearPlayerAvatar,
    profile,
    updateProfile,
  } = usePlayerProfile();

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [displayNameInput, setDisplayNameInput] = useState<string>(
    () => profile.displayName || user?.displayName || '',
  );
  const [countryInput, setCountryInput] = useState<string>(() => profile.country);
  const [openingInput, setOpeningInput] = useState<string>(() => profile.favoriteOpening);
  const [bioInput, setBioInput] = useState<string>(() => profile.bio);

  const [saving, setSaving] = useState<boolean>(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [photoBusy, setPhotoBusy] = useState<boolean>(false);
  const [stats, setStats] = useState<ApiGameStats | null>(null);
  const [localGameCount, setLocalGameCount] = useState<number>(0);

  useEffect(() => {
    if (!profile.displayName && user?.displayName) {
      setDisplayNameInput(user.displayName);
    }
  }, [profile.displayName, user?.displayName]);

  useEffect(() => {
    let active = true;
    void listGames()
      .then((games) => {
        if (active) {
          setLocalGameCount(games.length);
        }
      })
      .catch(() => undefined);

    if (user) {
      void apiClient
        .getStats()
        .then((res) => {
          if (active) {
            setStats(res.stats);
          }
        })
        .catch(() => {
          if (active) {
            setStats(null);
          }
        });
    } else {
      setStats(null);
    }

    return () => {
      active = false;
    };
  }, [user]);

  const resolvedPreviewName =
    displayNameInput.trim() || profile.displayName || user?.displayName || t.play.you;

  const handlePhotoChange = async (file: File) => {
    setPhotoBusy(true);
    setError(null);
    setNotice(null);
    try {
      await setPlayerAvatarFromFile(file);
      setNotice(t.profile.photoUpdated);
    } catch {
      setError(t.profile.photoError);
    } finally {
      setPhotoBusy(false);
    }
  };

  const handleRemovePhoto = () => {
    clearPlayerAvatar();
    setError(null);
    setNotice(t.profile.photoRemoved);
  };

  const handleSaveProfile = async (e: FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    setError(null);

    const trimmedName = displayNameInput.trim();
    updateProfile({
      displayName: trimmedName,
      country: countryInput.trim(),
      favoriteOpening: openingInput.trim(),
      bio: bioInput.trim(),
    });

    if (user && trimmedName.length >= 2 && trimmedName !== user.displayName) {
      try {
        await updateDisplayName(trimmedName);
        setNotice(t.profile.savedNotice);
      } catch {
        setError(t.profile.syncNameError);
      } finally {
        setSaving(false);
      }
      return;
    }

    setNotice(t.profile.savedNotice);
    setSaving(false);
  };

  const pieceStyles: PieceStyle[] = ['classic', 'sculpted', 'modern'];

  return (
    <div data-testid="profile-view" className="h-full min-h-0 overflow-y-auto py-3 px-1 sm:px-2">
      <div className="max-w-3xl mx-auto space-y-4 pb-6">
        {/* Page header */}
        <div>
          <h1 className="text-lg sm:text-xl font-bold tracking-tight flex items-center gap-2">
            <User className="w-5 h-5 text-emerald-500 shrink-0" />
            {t.profile.title}
          </h1>
          <p className="text-xs sm:text-sm text-stone-500 dark:text-stone-400 mt-0.5">
            {t.profile.subtitle}
          </p>
        </div>

        {/* Hero / Photo card */}
        <section className="rounded-2xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#1f1d1a] p-4 sm:p-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <div
              data-testid="profile-avatar-preview"
              className="w-20 h-20 sm:w-24 sm:h-24 rounded-2xl overflow-hidden border-2 border-stone-300 dark:border-stone-700 bg-stone-200 dark:bg-[#2f2e2b] flex items-center justify-center shrink-0"
            >
              {playerAvatarUrl ? (
                <img
                  src={playerAvatarUrl}
                  alt={resolvedPreviewName}
                  data-testid="player-avatar-img"
                  className="w-full h-full object-cover"
                />
              ) : (
                <div className="w-12 h-12 sm:w-14 sm:h-14">
                  <ChessPieceSvg type="p" color="w" />
                </div>
              )}
            </div>

            <div className="flex-1 min-w-0 space-y-2">
              <div>
                <h2 className="text-base sm:text-lg font-bold truncate">{resolvedPreviewName}</h2>
                <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                  {countryInput.trim() && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                      {countryInput.trim()}
                    </span>
                  )}
                  {openingInput.trim() && (
                    <span className="inline-flex items-center gap-1">
                      <BookOpen className="w-3.5 h-3.5 text-indigo-500 shrink-0" />
                      {openingInput.trim()}
                    </span>
                  )}
                  {user ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium">
                      {user.email}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-stone-200 dark:bg-stone-800 text-stone-600 dark:text-stone-300 text-[11px] font-medium">
                      {t.profile.guestBadge}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  disabled={photoBusy}
                  data-testid="change-player-avatar-btn"
                  onClick={() => fileInputRef.current?.click()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-semibold cursor-pointer"
                >
                  <Camera className="w-3.5 h-3.5" />
                  {t.profile.changePhotoBtn}
                </button>
                {playerAvatarUrl && (
                  <button
                    type="button"
                    data-testid="clear-player-avatar-btn"
                    onClick={handleRemovePhoto}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-rose-500/40 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10 text-xs font-semibold cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t.profile.removePhotoBtn}
                  </button>
                )}
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/*"
                  data-testid="player-avatar-input"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      void handlePhotoChange(file);
                    }
                    e.target.value = '';
                  }}
                />
              </div>
              <p className="text-[11px] text-stone-500 dark:text-stone-400">
                {t.profile.photoHint}
              </p>
            </div>
          </div>
        </section>

        {/* Feedback banner */}
        {notice && (
          <div
            data-testid="profile-notice"
            className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 px-3.5 py-2.5 text-xs text-emerald-700 dark:text-emerald-300 font-medium"
          >
            {notice}
          </div>
        )}
        {error && (
          <div className="rounded-xl border border-rose-500/40 bg-rose-500/10 px-3.5 py-2.5 text-xs text-rose-600 dark:text-rose-400 font-medium">
            {error}
          </div>
        )}

        {/* Identity form */}
        <section className="rounded-2xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#1f1d1a] p-4 sm:p-5 space-y-3.5">
          <h2 className="text-sm font-bold">{t.profile.identityTitle}</h2>
          <form onSubmit={(e) => void handleSaveProfile(e)} className="space-y-3">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  {t.profile.displayNameLabel}
                </label>
                <input
                  type="text"
                  data-testid="profile-display-name-input"
                  maxLength={60}
                  value={displayNameInput}
                  onChange={(e) => setDisplayNameInput(e.target.value)}
                  placeholder={t.profile.displayNamePlaceholder}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 py-2 text-sm"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                  {t.profile.countryLabel}
                </label>
                <input
                  type="text"
                  data-testid="profile-country-input"
                  maxLength={40}
                  value={countryInput}
                  onChange={(e) => setCountryInput(e.target.value)}
                  placeholder={t.profile.countryPlaceholder}
                  className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 py-2 text-sm"
                />
              </div>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                {t.profile.favoriteOpeningLabel}
              </label>
              <input
                type="text"
                data-testid="profile-opening-input"
                maxLength={80}
                value={openingInput}
                onChange={(e) => setOpeningInput(e.target.value)}
                placeholder={t.profile.favoriteOpeningPlaceholder}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-600 dark:text-stone-400 mb-1">
                {t.profile.bioLabel}
              </label>
              <textarea
                rows={3}
                data-testid="profile-bio-input"
                maxLength={160}
                value={bioInput}
                onChange={(e) => setBioInput(e.target.value)}
                placeholder={t.profile.bioPlaceholder}
                className="w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 py-2 text-sm resize-none"
              />
            </div>

            <div className="flex justify-end">
              <button
                type="submit"
                disabled={saving}
                data-testid="profile-save-btn"
                className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs sm:text-sm font-semibold cursor-pointer"
              >
                <Save className="w-4 h-4" />
                {saving ? t.profile.savingBtn : t.profile.saveBtn}
              </button>
            </div>
          </form>
        </section>

        {/* Preferences card */}
        <section className="rounded-2xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#1f1d1a] p-4 sm:p-5 space-y-3.5">
          <h2 className="text-sm font-bold">{t.profile.preferencesTitle}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Theme */}
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 p-3 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-stone-600 dark:text-stone-300">
                {theme === 'dark' ? t.theme.toDark : t.theme.toLight}
              </span>
              <button
                type="button"
                onClick={toggleTheme}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-semibold cursor-pointer"
              >
                {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                {theme === 'dark' ? t.theme.toLight : t.theme.toDark}
              </button>
            </div>

            {/* Language */}
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 p-3 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-stone-600 dark:text-stone-300 inline-flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-emerald-500" />
                {t.lang.label}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => setLocale('pt-BR')}
                  className={`px-2 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    locale === 'pt-BR'
                      ? 'bg-emerald-600 text-white'
                      : 'border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
                  }`}
                >
                  PT-BR
                </button>
                <button
                  type="button"
                  onClick={() => setLocale('en')}
                  className={`px-2 py-1 rounded-md text-xs font-semibold cursor-pointer ${
                    locale === 'en'
                      ? 'bg-emerald-600 text-white'
                      : 'border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
                  }`}
                >
                  EN
                </button>
              </div>
            </div>

            {/* Piece style */}
            <div className="rounded-xl border border-stone-200 dark:border-stone-800 p-3 space-y-1.5">
              <span className="block text-xs font-medium text-stone-600 dark:text-stone-300">
                {t.pieceStyle.label}
              </span>
              <div className="flex flex-wrap gap-1">
                {pieceStyles.map((style) => (
                  <button
                    key={style}
                    type="button"
                    onClick={() => setPieceStyle(style)}
                    className={`px-2 py-1 rounded-md text-[11px] font-semibold cursor-pointer ${
                      pieceStyle === style
                        ? 'bg-emerald-600 text-white'
                        : 'border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800'
                    }`}
                  >
                    {t.pieceStyle[style]}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Account & Stats card */}
        <section className="rounded-2xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#1f1d1a] p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-bold">{t.profile.accountSectionTitle}</h2>
            <div className="flex items-center gap-2">
              {user && (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={() => void syncNow()}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-semibold disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  {syncing ? t.account.syncing : t.account.syncNowBtn}
                </button>
              )}
              <button
                type="button"
                data-testid="account-btn"
                onClick={onOpenAccountModal}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-stone-900 dark:bg-stone-100 text-white dark:text-stone-900 hover:opacity-90 text-xs font-semibold cursor-pointer"
              >
                <User className="w-3.5 h-3.5" />
                {user ? t.profile.openAccountBtn : t.profile.manageAccountBtn}
              </button>
            </div>
          </div>

          {user ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600 dark:text-stone-300">
                <span>{user.email}</span>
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

              {stats && (
                <div className="grid grid-cols-5 gap-2 text-center">
                  <div className="rounded-xl bg-stone-100 dark:bg-stone-900 p-2.5">
                    <div className="text-base font-bold">{stats.totalGames}</div>
                    <div className="text-[11px] text-stone-500">{t.account.statsGames}</div>
                  </div>
                  <div className="rounded-xl bg-stone-100 dark:bg-stone-900 p-2.5">
                    <div className="text-base font-bold">{stats.reviewedGames}</div>
                    <div className="text-[11px] text-stone-500">{t.account.statsReviewed}</div>
                  </div>
                  <div className="rounded-xl bg-emerald-500/10 p-2.5">
                    <div className="text-base font-bold text-emerald-600 dark:text-emerald-400">
                      {stats.wins}
                    </div>
                    <div className="text-[11px] text-stone-500">{t.account.statsWins}</div>
                  </div>
                  <div className="rounded-xl bg-rose-500/10 p-2.5">
                    <div className="text-base font-bold text-rose-600 dark:text-rose-400">
                      {stats.losses}
                    </div>
                    <div className="text-[11px] text-stone-500">{t.account.statsLosses}</div>
                  </div>
                  <div className="rounded-xl bg-stone-100 dark:bg-stone-900 p-2.5">
                    <div className="text-base font-bold">{stats.draws}</div>
                    <div className="text-[11px] text-stone-500">{t.account.statsDraws}</div>
                  </div>
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-2 text-xs text-stone-600 dark:text-stone-400">
              <p>{t.profile.guestDescription}</p>
              <p className="font-medium text-stone-700 dark:text-stone-200">
                {t.profile.localGamesLabel}:{' '}
                <span className="font-mono font-bold text-emerald-600 dark:text-emerald-400">
                  {localGameCount}
                </span>
              </p>
            </div>
          )}
        </section>
      </div>
    </div>
  );
}
