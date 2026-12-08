import { useEffect, useState } from 'react';
import { Copy, Sparkles, Trash2 } from 'lucide-react';
import { useI18n } from '../i18n/I18nContext';
import { deleteGame, listGames, type StoredGame } from '../services/storage';

interface HistoryViewProps {
  onOpenReview: (game: StoredGame) => void;
}

export function HistoryView({ onOpenReview }: HistoryViewProps) {
  const { t } = useI18n();
  const [games, setGames] = useState<StoredGame[]>([]);
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const load = async () => {
    const items = await listGames();
    setGames(items);
  };

  useEffect(() => {
    void load();
  }, []);

  const handleDelete = async (id: string) => {
    await deleteGame(id);
    setGames((prev) => prev.filter((g) => g.id !== id));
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
    return t.history.modeImported;
  };

  return (
    <div className="h-full min-h-0 max-w-3xl w-full mx-auto flex flex-col gap-3 overflow-hidden">
      <div className="shrink-0">
        <h1 className="text-xl sm:text-2xl font-bold">{t.history.title}</h1>
        <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 mt-0.5">
          {t.history.subtitle}
        </p>
      </div>

      {games.length === 0 ? (
        <div className="rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-8 text-center text-sm text-stone-500 dark:text-stone-400">
          {t.history.empty}
        </div>
      ) : (
        <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
          {games.map((g) => (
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
                      g.review
                        ? 'bg-emerald-500/15 text-emerald-600 dark:text-emerald-400'
                        : 'bg-stone-200 dark:bg-stone-800 text-stone-500'
                    }`}
                  >
                    {g.review ? t.history.reviewedBadge : t.history.notReviewedBadge}
                  </span>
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
                  onClick={() => handleDelete(g.id)}
                  title={t.history.delete}
                  className="p-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-red-500/10 hover:text-red-500 cursor-pointer"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
