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
import { AccountStatsGrid } from '../components/AccountStatsGrid';
import { Avatar, Banner, Button, Card, PageHeader, SegmentedControl } from '../components/ui';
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

  const pieceStyles: PieceStyle[] = ['modern', 'classic', 'sculpted'];
  const fieldClass =
    'w-full rounded-lg border border-line-strong bg-surface-subtle px-3 py-2 text-sm text-stone-900 dark:text-stone-100';

  return (
    <div data-testid="profile-view" className="h-full min-h-0 overflow-y-auto py-2 px-1 sm:px-2">
      <div className="max-w-3xl mx-auto space-y-4 pb-6">
        <PageHeader
          title={t.profile.title}
          subtitle={t.profile.subtitle}
          icon={<User className="w-5 h-5 text-emerald-600 dark:text-emerald-400 shrink-0" />}
        />

        {/* Hero / Photo card */}
        <Card className="p-4 sm:p-5">
          <div className="flex flex-col sm:flex-row sm:items-center gap-4">
            <Avatar
              name={resolvedPreviewName}
              src={playerAvatarUrl}
              size="lg"
              fallbackPieceColor="w"
              slotTestId="profile-avatar-preview"
              imgTestId="player-avatar-img"
            />

            <div className="flex-1 min-w-0 space-y-2">
              <div>
                <h2 className="text-base sm:text-lg font-semibold truncate">
                  {resolvedPreviewName}
                </h2>
                <div className="flex flex-wrap items-center gap-2 mt-0.5 text-xs text-stone-500 dark:text-stone-400">
                  {countryInput.trim() && (
                    <span className="inline-flex items-center gap-1">
                      <MapPin className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400 shrink-0" />
                      {countryInput.trim()}
                    </span>
                  )}
                  {openingInput.trim() && (
                    <span className="inline-flex items-center gap-1">
                      <BookOpen className="w-3.5 h-3.5 text-stone-500 dark:text-stone-400 shrink-0" />
                      {openingInput.trim()}
                    </span>
                  )}
                  {user ? (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-emerald-500/10 text-emerald-700 dark:text-emerald-300 text-[11px] font-medium">
                      {user.email}
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-surface-inset text-stone-600 dark:text-stone-300 text-[11px] font-medium">
                      {t.profile.guestBadge}
                    </span>
                  )}
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <Button
                  variant="primary"
                  disabled={photoBusy}
                  data-testid="change-player-avatar-btn"
                  onClick={() => fileInputRef.current?.click()}
                >
                  <Camera className="w-3.5 h-3.5" />
                  {t.profile.changePhotoBtn}
                </Button>
                {playerAvatarUrl && (
                  <Button
                    variant="secondary"
                    data-testid="clear-player-avatar-btn"
                    onClick={handleRemovePhoto}
                    className="border-rose-500/35 text-rose-600 dark:text-rose-400 hover:bg-rose-500/10"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    {t.profile.removePhotoBtn}
                  </Button>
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
        </Card>

        {notice && (
          <Banner tone="success" testId="profile-notice">
            {notice}
          </Banner>
        )}
        {error && <Banner tone="error">{error}</Banner>}

        {/* Identity form */}
        <Card className="p-4 sm:p-5 space-y-3.5">
          <h2 className="text-sm font-semibold">{t.profile.identityTitle}</h2>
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
                  className={fieldClass}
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
                  className={fieldClass}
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
                className={fieldClass}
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
                className={`${fieldClass} resize-none`}
              />
            </div>

            <div className="flex justify-end">
              <Button
                type="submit"
                variant="primary"
                size="md"
                disabled={saving}
                data-testid="profile-save-btn"
              >
                <Save className="w-4 h-4" />
                {saving ? t.profile.savingBtn : t.profile.saveBtn}
              </Button>
            </div>
          </form>
        </Card>

        {/* Preferences card */}
        <Card className="p-4 sm:p-5 space-y-3.5">
          <h2 className="text-sm font-semibold">{t.profile.preferencesTitle}</h2>
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
            {/* Theme */}
            <div className="rounded-md border border-line-subtle bg-surface-subtle p-3 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-stone-600 dark:text-stone-300">
                {theme === 'dark' ? t.theme.toDark : t.theme.toLight}
              </span>
              <Button variant="secondary" size="xs" onClick={toggleTheme}>
                {theme === 'dark' ? <Sun className="w-3.5 h-3.5" /> : <Moon className="w-3.5 h-3.5" />}
                {theme === 'dark' ? t.theme.toLight : t.theme.toDark}
              </Button>
            </div>

            {/* Language */}
            <div className="rounded-md border border-line-subtle bg-surface-subtle p-3 flex items-center justify-between gap-2">
              <span className="text-xs font-medium text-stone-600 dark:text-stone-300 inline-flex items-center gap-1.5">
                <Globe className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" />
                {t.lang.label}
              </span>
              <SegmentedControl
                size="xs"
                accent="emerald"
                value={locale}
                onChange={setLocale}
                options={[
                  { value: 'pt-BR', label: 'PT-BR' },
                  { value: 'en', label: 'EN' },
                ]}
              />
            </div>

            {/* Piece style */}
            <div className="rounded-md border border-line-subtle bg-surface-subtle p-3 space-y-1.5">
              <span className="block text-xs font-medium text-stone-600 dark:text-stone-300">
                {t.pieceStyle.label}
              </span>
              <SegmentedControl
                size="xs"
                accent="emerald"
                fullWidth
                value={pieceStyle}
                onChange={setPieceStyle}
                options={pieceStyles.map((style) => ({
                  value: style,
                  label: t.pieceStyle[style],
                }))}
              />
            </div>
          </div>
        </Card>

        {/* Account & Stats card */}
        <Card className="p-4 sm:p-5 space-y-3.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-sm font-semibold">{t.profile.accountSectionTitle}</h2>
            <div className="flex items-center gap-2">
              {user && (
                <Button variant="secondary" disabled={syncing} onClick={() => void syncNow()}>
                  <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
                  {syncing ? t.account.syncing : t.account.syncNowBtn}
                </Button>
              )}
              <Button variant="secondary" data-testid="account-btn" onClick={onOpenAccountModal}>
                <User className="w-3.5 h-3.5" />
                {user ? t.profile.openAccountBtn : t.profile.manageAccountBtn}
              </Button>
            </div>
          </div>

          {user ? (
            <div className="space-y-3">
              <div className="flex flex-wrap items-center gap-2 text-xs text-stone-600 dark:text-stone-300">
                <span>{user.email}</span>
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

              {stats && <AccountStatsGrid stats={stats} />}
            </div>
          ) : (
            <div className="space-y-2 text-xs text-stone-600 dark:text-stone-400">
              <p>{t.profile.guestDescription}</p>
              <p className="font-medium text-stone-700 dark:text-stone-200">
                {t.profile.localGamesLabel}:{' '}
                <span className="font-mono font-bold tabular-nums text-emerald-700 dark:text-emerald-400">
                  {localGameCount}
                </span>
              </p>
            </div>
          )}
        </Card>
      </div>
    </div>
  );
}
