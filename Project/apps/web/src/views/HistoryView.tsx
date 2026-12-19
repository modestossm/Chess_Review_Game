import { useCallback, useEffect, useState } from 'react';
import { Cloud, Copy, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { Button, Card, Modal, PageHeader } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { apiClient } from '../services/apiClient';
import { deleteGame, listGames, type StoredGame } from '../services/storage';
import { pullGamesFromServer } from '../services/syncService';

interface HistoryViewProps {
  onOpenReview: (game: StoredGame) => void;
}

export function HistoryView({ onOpenReview }: HistoryViewProps) {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const [games, setGames] = useState<StoredGame[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState<boolean>(false);
  const [pendingDelete, setPendingDelete] = useState<StoredGame | null>(null);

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

      {games.length === 0 ? (
        <Card className="p-8 text-center text-sm text-stone-500 dark:text-stone-400">
          {t.history.empty}
        </Card>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
          {games.map((g) => {
            const hasReview = Boolean(g.review) || g.reviewStatus === 'completed';
            return (
              <Card
                key={g.id}
                testId={`history-item-${g.id}`}
                className="flex flex-wrap items-center justify-between gap-3 p-3.5 sm:p-4"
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
