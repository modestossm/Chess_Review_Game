import { useState, type ChangeEvent } from 'react';
import {
  ChessParseError,
  exportPgn,
  fetchChessComUserGames,
  fetchLichessGamePgn,
  fetchLichessUserGames,
  findChessComGameById,
  parseExternalReference,
  parsePgnOrFen,
  type ExternalGameSummary,
} from '@chess/chess-core';
import { FileUp, Globe, Search, Sparkles } from 'lucide-react';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { saveGame, type StoredGame } from '../services/storage';
import { syncGameCreated } from '../services/syncService';

interface ImportViewProps {
  onOpenReview: (game: StoredGame) => void;
  onPlayFromFen: (fen: string) => void;
}

type ImportTab = 'pgn' | 'lichess' | 'chesscom';

function createId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `imp-${Date.now()}-${Math.random().toString(16).slice(2, 8)}`;
}

export function ImportView({ onOpenReview, onPlayFromFen }: ImportViewProps) {
  const { t } = useI18n();
  const { user } = useAuth();
  const [tab, setTab] = useState<ImportTab>('pgn');
  const [pgnInput, setPgnInput] = useState('');
  const [lichessQuery, setLichessQuery] = useState('');
  const [chessComUsername, setChessComUsername] = useState('');
  const [chessComGameUrl, setChessComGameUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [externalGames, setExternalGames] = useState<ExternalGameSummary[]>([]);

  const saveParsedAndReview = async (
    rawPgn: string,
    source: 'local' | 'lichess' | 'chesscom',
    extra?: { whiteName?: string; blackName?: string },
  ) => {
    const parsed = parsePgnOrFen(rawPgn);
    if (parsed.kind === 'fen' || parsed.moves.length === 0) {
      setError(t.import.errors.noMovesForReview);
      return;
    }

    const whiteName = extra?.whiteName ?? parsed.headers['White'] ?? t.play.colorWhite;
    const blackName = extra?.blackName ?? parsed.headers['Black'] ?? t.play.colorBlack;
    const pgn = exportPgn({
      moves: parsed.moves,
      startingFen: parsed.startingFen,
      headers: parsed.headers,
      result: parsed.gameOver.result !== '*' ? parsed.gameOver.result : parsed.headers['Result'],
    });

    const stored: StoredGame = {
      id: createId(),
      createdAt: new Date().toISOString(),
      mode: 'imported',
      source,
      whiteName,
      blackName,
      startingFen: parsed.startingFen,
      finalFen: parsed.finalFen,
      pgn,
      moves: parsed.moves,
      gameOver: parsed.gameOver,
    };

    await saveGame(stored);
    if (user) {
      const synced = await syncGameCreated(stored);
      onOpenReview(synced);
      return;
    }
    onOpenReview(stored);
  };

  const handleImportPgnSubmit = async () => {
    setError(null);
    if (!pgnInput.trim()) {
      setError(t.import.errors.empty);
      return;
    }
    try {
      await saveParsedAndReview(pgnInput, 'local');
    } catch (err) {
      if (err instanceof ChessParseError) {
        setError(
          err.code === 'INVALID_FEN'
            ? t.import.errors.invalidFen
            : err.code === 'EMPTY_INPUT'
              ? t.import.errors.empty
              : t.import.errors.invalidPgn,
        );
      } else {
        setError(t.import.errors.invalidPgn);
      }
    }
  };

  const handlePlayFromFen = () => {
    setError(null);
    if (!pgnInput.trim()) {
      setError(t.import.errors.empty);
      return;
    }
    try {
      const parsed = parsePgnOrFen(pgnInput);
      onPlayFromFen(parsed.finalFen);
    } catch {
      setError(t.import.errors.invalidFen);
    }
  };

  const handleFileUpload = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) {
      return;
    }
    const text = await file.text();
    setPgnInput(text);
    setError(null);
  };

  const handleLichessSearch = async () => {
    setError(null);
    setExternalGames([]);
    const ref = parseExternalReference(lichessQuery);
    if (!ref) {
      setError(t.import.errors.empty);
      return;
    }
    setLoading(true);
    try {
      if (ref.kind === 'lichess-game') {
        const pgn = await fetchLichessGamePgn(ref.gameId);
        await saveParsedAndReview(pgn, 'lichess');
      } else if (ref.kind === 'username') {
        const games = await fetchLichessUserGames(ref.username, 12);
        setExternalGames(games);
        if (games.length === 0) {
          setError(t.import.noGamesFound);
        }
      } else {
        setError(t.import.errors.invalidPgn);
      }
    } catch {
      setError(t.import.errors.network);
    } finally {
      setLoading(false);
    }
  };

  const handleChessComSearch = async () => {
    setError(null);
    setExternalGames([]);
    const cleanUser = chessComUsername.trim();
    if (!cleanUser) {
      setError(t.import.errors.empty);
      return;
    }
    setLoading(true);
    try {
      const urlRef = chessComGameUrl.trim() ? parseExternalReference(chessComGameUrl) : null;
      if (urlRef?.kind === 'chesscom-game') {
        const found = await findChessComGameById(cleanUser, urlRef.gameId);
        if (found) {
          await saveParsedAndReview(found.pgn, 'chesscom', {
            whiteName: found.white,
            blackName: found.black,
          });
          return;
        }
      }
      const games = await fetchChessComUserGames(cleanUser, 12);
      setExternalGames(games);
      if (games.length === 0) {
        setError(t.import.noGamesFound);
      }
    } catch {
      setError(t.import.errors.network);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="h-full min-h-0 max-w-3xl w-full mx-auto flex flex-col gap-3 overflow-hidden">
      <div className="shrink-0">
        <h1 className="text-xl sm:text-2xl font-bold">{t.import.title}</h1>
        <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-400 mt-0.5">
          {t.import.subtitle}
        </p>
      </div>

      {/* Tabs */}
      <div className="shrink-0 flex gap-2 border-b border-stone-300 dark:border-stone-800 pb-2">
        {(
          [
            ['pgn', t.import.tabPgn],
            ['lichess', t.import.tabLichess],
            ['chesscom', t.import.tabChessCom],
          ] as const
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => {
              setTab(key);
              setError(null);
              setExternalGames([]);
            }}
            className={`px-4 py-2 rounded-lg text-sm font-semibold transition cursor-pointer ${
              tab === key
                ? 'bg-emerald-600 text-white'
                : 'hover:bg-stone-200 dark:hover:bg-stone-800 text-stone-700 dark:text-stone-300'
            }`}
          >
            {label}
          </button>
        ))}
      </div>

      {tab === 'pgn' && (
        <div className="flex-1 min-h-0 flex flex-col rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-4 space-y-3 overflow-hidden">
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="pgn-textarea" className="text-sm font-medium">
              {t.import.pgnLabel}
            </label>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-xs font-medium cursor-pointer">
              <FileUp className="w-3.5 h-3.5" />
              {t.import.uploadFile}
              <input
                type="file"
                accept=".pgn,.txt"
                onChange={handleFileUpload}
                className="sr-only"
              />
            </label>
          </div>

          <textarea
            id="pgn-textarea"
            data-testid="import-pgn-textarea"
            rows={5}
            value={pgnInput}
            onChange={(e) => setPgnInput(e.target.value)}
            placeholder={t.import.pgnPlaceholder}
            className="flex-1 min-h-0 w-full rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 p-3 font-mono text-sm resize-none focus:outline-none focus:ring-2 focus:ring-emerald-500"
          />

          <div className="shrink-0 flex flex-wrap gap-2">
            <button
              type="button"
              data-testid="import-open-review-btn"
              onClick={handleImportPgnSubmit}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-sm font-semibold transition cursor-pointer"
            >
              <Sparkles className="w-4 h-4" />
              {t.import.openReview}
            </button>
            <button
              type="button"
              onClick={handlePlayFromFen}
              className="inline-flex items-center gap-2 px-4 py-2.5 rounded-lg border border-stone-300 dark:border-stone-700 hover:bg-stone-100 dark:hover:bg-stone-800 text-sm font-medium transition cursor-pointer"
            >
              {t.import.playFromFen}
            </button>
          </div>
        </div>
      )}

      {tab === 'lichess' && (
        <div className="rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-5 space-y-4">
          <p className="text-sm text-stone-600 dark:text-stone-300">{t.import.lichessHint}</p>
          <div className="flex gap-2">
            <input
              type="text"
              value={lichessQuery}
              onChange={(e) => setLichessQuery(e.target.value)}
              placeholder={t.import.usernameOrUrl}
              className="flex-1 rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 py-2 text-sm"
            />
            <button
              type="button"
              disabled={loading}
              onClick={handleLichessSearch}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
            >
              <Search className="w-4 h-4" />
              {loading ? t.import.searching : t.import.search}
            </button>
          </div>
        </div>
      )}

      {tab === 'chesscom' && (
        <div className="rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-5 space-y-4">
          <p className="text-sm text-stone-600 dark:text-stone-300">{t.import.chessComHint}</p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <input
              type="text"
              value={chessComUsername}
              onChange={(e) => setChessComUsername(e.target.value)}
              placeholder={t.import.usernameLabel}
              className="rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={chessComGameUrl}
              onChange={(e) => setChessComGameUrl(e.target.value)}
              placeholder={t.import.optionalGameUrl}
              className="rounded-lg border border-stone-300 dark:border-stone-700 bg-stone-50 dark:bg-stone-900 px-3 py-2 text-sm"
            />
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={handleChessComSearch}
            className="inline-flex items-center gap-2 px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-sm font-semibold cursor-pointer"
          >
            <Globe className="w-4 h-4" />
            {loading ? t.import.searching : t.import.search}
          </button>
        </div>
      )}

      {error && (
        <div className="rounded-lg border border-red-500/40 bg-red-500/10 px-4 py-3 text-sm text-red-500 dark:text-red-400">
          {error}
        </div>
      )}

      {externalGames.length > 0 && (
        <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
          {externalGames.map((g) => (
            <div
              key={`${g.source}-${g.id}`}
              className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-stone-300 dark:border-stone-800 bg-white dark:bg-[#22201d] p-3.5"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">
                  {g.white} {g.whiteElo ? `(${g.whiteElo})` : ''} vs {g.black}{' '}
                  {g.blackElo ? `(${g.blackElo})` : ''}
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {g.date} · {g.speed ?? g.source} · {g.result}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  saveParsedAndReview(g.pgn, g.source, {
                    whiteName: g.white,
                    blackName: g.black,
                  })
                }
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold cursor-pointer"
              >
                {t.import.openGame}
              </button>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
