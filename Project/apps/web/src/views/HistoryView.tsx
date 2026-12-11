import { useCallback, useEffect, useState } from 'react';
import { Cloud, Copy, RefreshCw, Sparkles, Trash2 } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { apiClient } from '../services/apiClient';
import { deleteGame, listGames, type StoredGame } from '../services/storage';
import { pullGamesFromServer } from '../services/syncService';

interface HistoryViewProps {
  onOpenReview: (game: StoredGame) => void;
}

export function HistoryView({ onOpenReview }: HistoryViewProps) {
  const { t } = useI18n();
  const { user } = useAuth();
  const [games, setGames] = useState<StoredGame[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [syncing, setSyncing] = useState<boolean>(false);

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

  const handleDelete = async (game: StoredGame) => {
    await deleteGame(game.id);
    setGames((prev) => prev.filter((g) => g.id !== game.id));
    if (user && game.remoteId) {
      void apiClient.deleteGame(game.remoteId).catch(() => undefined);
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
      <div className="shrink-0 flex items-start justify-between gap-3">
        <div>
          <h1 className="text-xl sm:text-2xl font-bold">{t.history.title}</h1>
          <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 mt-0.5">
            {t.history.subtitle}
          </p>
        </div>
        {user && (
          <button
            type="button"
            disabled={syncing}
            onClick={() => void load()}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 disabled:opacity-50 text-xs font-semibold shrink-0 cursor-pointer"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${syncing ? 'animate-spin' : ''}`} />
            {syncing ? t.history.syncing : t.history.syncNowBtn}
          </button>
        )}
      </div>

      {games.length === 0 ? (
        <div className="rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-8 text-center text-sm text-stone-500 dark:text-stone-400">
          {t.history.empty}
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
          {games.map((g) => {
            const hasReview = Boolean(g.review) || g.reviewStatus === 'completed';
            return (
              <div
                key={g.id}
                data-testid={`history-item-${g.id}`}
                className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-4"
              >
                <div className="space-y-1 min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-bold truncate">
                      {g.whiteName} vs {g.blackName}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[11px] font-medium bg-stone-200 dark:bg-stone-800">
                      {modeLabel(g)}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[11px] font-medium ${
                        hasReview
                          ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                          : 'bg-stone-200 dark:bg-stone-800 text-stone-500'
                      }`}
                    >
                      {hasReview ? t.history.reviewedBadge : t.history.notReviewedBadge}
                    </span>
                    {user && (
                      <span
                        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[11px] font-medium ${
                          g.remoteId
                            ? 'bg-sky-500/15 text-sky-600 dark:text-sky-400'
                            : 'bg-stone-200 dark:bg-stone-800 text-stone-500'
                        }`}
                      >
                        <Cloud className="w-3 h-3" />
                        {g.remoteId ? t.history.syncedBadge : t.history.localOnlyBadge}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-stone-500 dark:text-stone-400">
                    {new Date(g.createdAt).toLocaleString()} · {g.moves.length} plies ·{' '}
                    <span className="font-mono font-semibold">{g.gameOver.result}</span>
                  </p>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenReview(g)}
                    className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
                  >
                    <Sparkles className="w-3.5 h-3.5" />
                    {t.history.openReview}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleCopyPgn(g)}
                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs cursor-pointer"
                  >
                    <Copy className="w-3.5 h-3.5" />
                    {copiedId === g.id ? 'OK' : t.history.exportPgn}
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleDelete(g)}
                    title={t.history.delete}
                    className="p-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-red-500/10 hover:text-red-500 cursor-pointer"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
