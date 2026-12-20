import { useCallback, useEffect, useMemo, useState } from 'react';
import { Cloud, Copy, RefreshCw, Sparkles, Star, Trash2 } from 'lucide-react';
import { Button, Card, Modal, PageHeader, SegmentedControl } from '../components/ui';
import { UnfavoriteConfirmModal } from '../components/UnfavoriteConfirmModal';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { apiClient } from '../services/apiClient';
import { deleteGame, listGames, type StoredGame } from '../services/storage';
import { pullGamesFromServer, syncGameFavorite } from '../services/syncService';

interface HistoryViewProps {
  onOpenReview: (game: StoredGame) => void;
}

export function HistoryView({ onOpenReview }: HistoryViewProps) {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const [games, setGames] = useState<StoredGame[]>([]);
  const [filter, setFilter] = useState<'all' | 'favorites'>('all');
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [pendingDelete, setPendingDelete] = useState<StoredGame | null>(null);
  const [pendingUnfavorite, setPendingUnfavorite] = useState<StoredGame | null>(null);

  const favoriteCount = useMemo(
    () => games.reduce((acc, g) => acc + (g.isFavorite ? 1 : 0), 0),
    [games],
  );

  const visibleGames = useMemo(
    () => (filter === 'favorites' ? games.filter((g) => Boolean(g.isFavorite)) : games),
    [filter, games],
  );

  const load = useCallback(async () => {
    const localItems = await listGames();
    setGames(localItems);
    if (user) {
      setSyncing(true);
      try {
        const merged = await pullGamesFromServer();
        setGames(merged);
      } catch {
        // Keep local games when offline
      } finally {
        setSyncing(false);
      }
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const confirmDelete = async () => {
    if (!pendingDelete) return;
    const target = pendingDelete;
    setPendingDelete(null);
    await deleteGame(target.id);
    setGames((prev) => prev.filter((g) => g.id !== target.id));
    if (user && target.remoteId) {
      void apiClient.deleteGame(target.remoteId).catch(() => undefined);
    }
  };

  const handleCopyPgn = async (game: StoredGame) => {
    try {
      await navigator.clipboard.writeText(game.pgn);
      setCopiedId(game.id);
      setTimeout(() => setCopiedId(null), 1500);
    } catch {
      // Fallback ignored if clipboard blocked
    }
  };

  const applyFavorite = (game: StoredGame, nextFavorite: boolean) => {
    setGames((prev) =>
      prev.map((item) => (item.id === game.id ? { ...item, isFavorite: nextFavorite } : item)),
    );
    void syncGameFavorite(game, nextFavorite, Boolean(user)).then((synced) => {
      if (synced.remoteId && synced.remoteId !== game.remoteId) {
        setGames((prev) =>
          prev.map((item) =>
            item.id === synced.id
              ? { ...item, remoteId: synced.remoteId, syncedAt: synced.syncedAt }
              : item,
          ),
        );
      }
    });
  };

  const handleToggleFavorite = (game: StoredGame) => {
    if (game.isFavorite) {
      setPendingUnfavorite(game);
      return;
    }
    applyFavorite(game, true);
  };

  const confirmUnfavorite = () => {
    if (!pendingUnfavorite) return;
    const target = pendingUnfavorite;
    setPendingUnfavorite(null);
    applyFavorite(target, false);
  };

  const modeLabel = (game: StoredGame) => {
    if (game.mode === 'bot') {
      return `${t.history.modeBot}${game.botElo ? ` (${game.botElo})` : ''}`;
    }
    if (game.mode === 'pass-and-play') {
      return t.history.modePassAndPlay;
    }
    if (game.mode === 'online') {
      return t.history.modeOnline;
    }
    return t.history.modeImported;
  };

  return (
    <div className="h-full min-h-0 max-w-3xl w-full mx-auto flex flex-col gap-3 overflow-hidden">
      <PageHeader
        title={t.history.title}
        subtitle={t.history.subtitle}
        className="shrink-0"
        actions={
          user ? (
            <Button variant="secondary" disabled={syncing} onClick={() => void load()}>
              <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
              {syncing ? t.history.syncing : t.history.syncNowBtn}
            </Button>
          ) : undefined
        }
      />

      {games.length > 0 && (
        <div className="shrink-0 flex items-center justify-between gap-2">
          <SegmentedControl
            size="sm"
            value={filter}
            onChange={setFilter}
            ariaLabel={t.history.title}
            options={[
              {
                value: 'all',
                testId: 'history-filter-all',
                label: (
                  <>
                    <span>{t.history.filterAll}</span>
                    <span className="tabular-nums text-[11px] opacity-75">({games.length})</span>
                  </>
                ),
              },
              {
                value: 'favorites',
                testId: 'history-filter-favorites',
                label: (
                  <>
                    <Star
                      className={`w-3.5 h-3.5 ${
                        favoriteCount > 0 ? 'fill-amber-400 text-amber-400' : 'text-stone-400'
                      }`}
                    />
                    <span>{t.history.filterFavorites}</span>
                    <span className="tabular-nums text-[11px] opacity-75">({favoriteCount})</span>
                  </>
                ),
              },
            ]}
          />
        </div>
      )}

      {games.length === 0 ? (
        <Card className="p-8 text-center text-sm text-stone-500 dark:text-stone-400">
          {t.history.empty}
        </Card>
      ) : visibleGames.length === 0 ? (
        <Card
          testId="history-empty-favorites"
          className="p-8 text-center flex flex-col items-center gap-3 text-sm text-stone-500 dark:text-stone-400"
        >
          <Star className="w-6 h-6 text-stone-400/70" />
          <p className="max-w-md">{t.history.emptyFavorites}</p>
          <Button variant="secondary" size="sm" onClick={() => setFilter('all')}>
            {t.history.showAllGames}
          </Button>
        </Card>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
          {visibleGames.map((g) => {
            const hasReview = Boolean(g.review) || g.reviewStatus === 'completed';
            const isFavorite = Boolean(g.isFavorite);
            return (
              <Card
                key={g.id}
                testId={`history-item-${g.id}`}
                className={`flex flex-wrap items-center justify-between gap-3 p-3.5 sm:p-4 ${
                  isFavorite ? 'border-l-2 border-l-amber-400/75' : ''
                }`}
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-sm font-semibold truncate">
                      {g.whiteName} vs {g.blackName}
                    </span>
                    <span className="px-2 py-0.5 rounded-md text-[11px] font-medium bg-surface-inset text-stone-700 dark:text-stone-300">
                      {modeLabel(g)}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md text-[11px] font-medium ${
                        hasReview
                          ? 'bg-emerald-500/10 text-emerald-700 dark:text-emerald-400'
                          : 'bg-surface-inset text-stone-500 dark:text-stone-400'
                      }`}
                    >
                      {hasReview ? t.history.reviewedBadge : t.history.notReviewedBadge}
                    </span>
                    {user && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[11px] font-medium ${
                          g.remoteId
                            ? 'bg-surface-subtle border border-line-subtle text-stone-700 dark:text-stone-300'
                            : 'bg-surface-inset text-stone-500 dark:text-stone-400'
                        }`}
                      >
                        <Cloud className="w-3 h-3" />
                        {g.remoteId ? t.history.syncedBadge : t.history.localOnlyBadge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400 flex flex-wrap items-center gap-x-1.5">
                    <span>{new Date(g.createdAt).toLocaleString(locale)}</span>
                    <span>·</span>
                    <span className="tabular-nums">{g.moves.length} plies</span>
                    <span>·</span>
                    <span className="font-mono font-semibold text-stone-700 dark:text-stone-200">
                      {g.gameOver.result}
                    </span>
                    {g.review && (
                      <>
                        <span>·</span>
                        <span className="font-mono tabular-nums text-stone-600 dark:text-stone-300">
                          {g.review.accuracyWhite.toFixed(0)}% / {g.review.accuracyBlack.toFixed(0)}%
                        </span>
                      </>
                    )}
                  </p>
                </div>

                <div className="flex items-center gap-1.5">
                  <Button variant="primary" size="xs" onClick={() => onOpenReview(g)}>
                    <Sparkles className="w-3.5 h-3.5" />
                    {t.history.openReview}
                  </Button>
                  <Button variant="secondary" size="xs" onClick={() => handleCopyPgn(g)}>
                    <Copy className="w-3.5 h-3.5" />
                    {copiedId === g.id ? t.history.copied : t.history.exportPgn}
                  </Button>
                  <button
                    type="button"
                    data-testid={`favorite-game-btn-${g.id}`}
                    aria-pressed={isFavorite}
                    onClick={() => handleToggleFavorite(g)}
                    title={isFavorite ? t.history.favoriteRemove : t.history.favoriteAdd}
                    aria-label={isFavorite ? t.history.favoriteRemove : t.history.favoriteAdd}
                    className={`p-1.5 rounded-md border transition-colors cursor-pointer ${
                      isFavorite
                        ? 'border-amber-400/45 bg-amber-500/10 text-amber-500 dark:text-amber-400 hover:bg-amber-500/15'
                        : 'border-line-strong text-stone-500 hover:border-amber-400/40 hover:bg-amber-500/10 hover:text-amber-500 dark:hover:text-amber-400'
                    }`}
                  >
                    <Star className={`w-3.5 h-3.5 ${isFavorite ? 'fill-current' : ''}`} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setPendingDelete(g)}
                    title={t.history.delete}
                    aria-label={t.history.delete}
                    className="p-1.5 rounded-md border border-line-strong text-stone-500 hover:bg-rose-500/10 hover:border-rose-500/35 hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </Card>
            );
          })}
        </div>
      )}

      <UnfavoriteConfirmModal
        game={pendingUnfavorite}
        onCancel={() => setPendingUnfavorite(null)}
        onConfirm={confirmUnfavorite}
      />

      <Modal
        open={Boolean(pendingDelete)}
        onClose={() => setPendingDelete(null)}
        title={t.history.confirmDeleteTitle}
        size="sm"
        closeLabel={t.history.confirmDeleteCancel}
      >
        <div className="space-y-4">
          <p className="text-sm text-stone-600 dark:text-stone-400">
            {t.history.confirmDeleteBody}
          </p>
          {pendingDelete && (
            <p className="text-xs font-medium text-stone-800 dark:text-stone-200 rounded-md bg-surface-subtle border border-line-subtle px-3 py-2 truncate">
              {pendingDelete.whiteName} vs {pendingDelete.blackName} ({pendingDelete.gameOver.result})
            </p>
          )}
          <div className="flex items-center justify-end gap-2">
            <Button variant="secondary" onClick={() => setPendingDelete(null)}>
              {t.history.confirmDeleteCancel}
            </Button>
            <Button variant="danger" onClick={() => void confirmDelete()}>
              {t.history.confirmDeleteConfirm}
            </Button>
          </div>
        </div>
      </Modal>
    </div>
  );
}
