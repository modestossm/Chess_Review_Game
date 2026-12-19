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
import { Banner, Button, Card, PageHeader, SegmentedControl } from '../components/ui';
import { useAuth } from '../contexts/AuthContext';
import { useI18n } from '../i18n/I18nContext';
import { saveGame, type StoredGame } from '../services/storage';
import { syncGameCreated } from '../services/syncService';
import { createLocalGameId } from '../utils/chessDisplay';

interface ImportViewProps {
  onOpenReview: (game: StoredGame) => void;
  onPlayFromFen: (fen: string) => void;
}

type ImportTab = 'pgn' | 'lichess' | 'chesscom';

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
      id: createLocalGameId(),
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
      <PageHeader title={t.import.title} subtitle={t.import.subtitle} className="shrink-0" />

      <div className="shrink-0">
        <SegmentedControl
          accent="emerald"
          value={tab}
          onChange={(next) => {
            setTab(next);
            setError(null);
            setExternalGames([]);
          }}
          options={[
            { value: 'pgn', label: t.import.tabPgn },
            { value: 'lichess', label: t.import.tabLichess },
            { value: 'chesscom', label: t.import.tabChessCom },
          ]}
        />
      </div>

      {tab === 'pgn' && (
        <Card className="flex-1 min-h-0 flex flex-col p-4 space-y-3 overflow-hidden">
          <div className="shrink-0 flex flex-wrap items-center justify-between gap-2">
            <label htmlFor="pgn-textarea" className="text-sm font-medium">
              {t.import.pgnLabel}
            </label>
            <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-line-strong bg-surface-subtle hover:bg-surface-inset text-xs font-medium transition-colors cursor-pointer">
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
            className="flex-1 min-h-0 w-full rounded-lg border border-line-strong bg-surface-subtle p-3 font-mono text-sm resize-none"
          />

          <div className="shrink-0 flex flex-wrap gap-2">
            <Button
              variant="primary"
              size="md"
              data-testid="import-open-review-btn"
              onClick={handleImportPgnSubmit}
            >
              <Sparkles className="w-4 h-4" />
              {t.import.openReview}
            </Button>
            <Button variant="secondary" size="md" onClick={handlePlayFromFen}>
              {t.import.playFromFen}
            </Button>
          </div>
        </Card>
      )}

      {tab === 'lichess' && (
        <Card className="p-4 sm:p-5 space-y-3.5">
          <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300">
            {t.import.lichessHint}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleLichessSearch();
            }}
            className="flex gap-2"
          >
            <input
              type="text"
              value={lichessQuery}
              onChange={(e) => setLichessQuery(e.target.value)}
              placeholder={t.import.usernameOrUrl}
              className="flex-1 min-w-0 rounded-lg border border-line-strong bg-surface-subtle px-3 py-2 text-sm"
            />
            <Button type="submit" variant="primary" size="md" disabled={loading}>
              <Search className="w-4 h-4" />
              {loading ? t.import.searching : t.import.search}
            </Button>
          </form>
        </Card>
      )}

      {tab === 'chesscom' && (
        <Card className="p-4 sm:p-5 space-y-3.5">
          <p className="text-xs sm:text-sm text-stone-600 dark:text-stone-300">
            {t.import.chessComHint}
          </p>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void handleChessComSearch();
            }}
            className="space-y-3"
          >
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <input
                type="text"
                value={chessComUsername}
                onChange={(e) => setChessComUsername(e.target.value)}
                placeholder={t.import.usernameLabel}
                className="rounded-lg border border-line-strong bg-surface-subtle px-3 py-2 text-sm"
              />
              <input
                type="text"
                value={chessComGameUrl}
                onChange={(e) => setChessComGameUrl(e.target.value)}
                placeholder={t.import.optionalGameUrl}
                className="rounded-lg border border-line-strong bg-surface-subtle px-3 py-2 text-sm"
              />
            </div>
            <Button type="submit" variant="primary" size="md" disabled={loading}>
              <Globe className="w-4 h-4" />
              {loading ? t.import.searching : t.import.search}
            </Button>
          </form>
        </Card>
      )}

      {error && <Banner tone="error">{error}</Banner>}

      {externalGames.length > 0 && (
        <div className="flex-1 min-h-0 overflow-y-auto space-y-2 pr-1">
          {externalGames.map((g) => (
            <Card
              key={`${g.source}-${g.id}`}
              className="flex flex-wrap items-center justify-between gap-3 p-3.5"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold truncate">
                  {g.white} {g.whiteElo ? `(${g.whiteElo})` : ''} vs {g.black}{' '}
                  {g.blackElo ? `(${g.blackElo})` : ''}
                </p>
                <p className="text-xs text-stone-500 dark:text-stone-400">
                  {g.date} · {g.speed ?? g.source} ·{' '}
                  <span className="font-mono font-semibold">{g.result}</span>
                </p>
              </div>
              <Button
                variant="primary"
                size="xs"
                onClick={() =>
                  saveParsedAndReview(g.pgn, g.source, {
                    whiteName: g.white,
                    blackName: g.black,
                  })
                }
              >
                {t.import.openGame}
              </Button>
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}
