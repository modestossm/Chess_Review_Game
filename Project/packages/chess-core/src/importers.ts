import { parsePgnOrFen } from './game.js';
import type { ExternalGameSummary } from './types.js';

export type ExternalReference =
  | { kind: 'lichess-game'; gameId: string }
  | { kind: 'chesscom-game'; gameId: string; username?: string }
  | { kind: 'username'; username: string };

/**
 * Interprets a pasted Lichess/Chess.com game URL or plain username.
 */
export function parseExternalReference(rawInput: string): ExternalReference | null {
  const trimmed = rawInput.trim();
  if (!trimmed) {
    return null;
  }

  const lichessMatch = trimmed.match(/lichess\.org\/([a-zA-Z0-9]{8})(?:[a-zA-Z0-9]{4})?/i);
  if (lichessMatch?.[1]) {
    return { kind: 'lichess-game', gameId: lichessMatch[1] };
  }

  const chessComGameMatch = trimmed.match(/chess\.com\/(?:game\/(?:live|daily)|live\/game)\/(\d+)/i);
  if (chessComGameMatch?.[1]) {
    return { kind: 'chesscom-game', gameId: chessComGameMatch[1] };
  }

  const chessComMemberMatch = trimmed.match(/chess\.com\/member\/([a-zA-Z0-9_-]+)/i);
  if (chessComMemberMatch?.[1]) {
    return { kind: 'username', username: chessComMemberMatch[1] };
  }

  const lichessProfileMatch = trimmed.match(/lichess\.org\/@\/([a-zA-Z0-9_-]+)/i);
  if (lichessProfileMatch?.[1]) {
    return { kind: 'username', username: lichessProfileMatch[1] };
  }

  if (/^[a-zA-Z0-9_-]{2,40}$/.test(trimmed)) {
    return { kind: 'username', username: trimmed };
  }

  return null;
}

/**
 * Downloads a single public Lichess game PGN by its 8-char ID.
 */
export async function fetchLichessGamePgn(
  gameId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<string> {
  const response = await fetchImpl(
    `https://lichess.org/game/export/${encodeURIComponent(gameId)}?clocks=false&evals=false`,
    {
      headers: { Accept: 'application/x-chess-pgn' },
    },
  );
  if (!response.ok) {
    throw new Error(`Lichess game export failed (${response.status})`);
  }
  return response.text();
}

interface LichessNdjsonGame {
  id: string;
  rated?: boolean;
  variant?: string;
  speed?: string;
  createdAt?: number;
  winner?: 'white' | 'black';
  status?: string;
  pgn?: string;
  players?: {
    white?: { user?: { name?: string }; rating?: number };
    black?: { user?: { name?: string }; rating?: number };
  };
}

function formatDateIso(timestampMs: number | undefined): string {
  if (!timestampMs) {
    return new Date().toISOString().slice(0, 10);
  }
  return new Date(timestampMs).toISOString().slice(0, 10);
}

/**
 * Fetches recent public standard games for a Lichess username.
 */
export async function fetchLichessUserGames(
  username: string,
  max = 12,
  fetchImpl: typeof fetch = fetch,
): Promise<ExternalGameSummary[]> {
  const url = `https://lichess.org/api/games/user/${encodeURIComponent(username.trim())}?max=${max}&pgnInJson=true&clocks=false&evals=false`;
  const response = await fetchImpl(url, {
    headers: { Accept: 'application/x-ndjson' },
  });
  if (!response.ok) {
    throw new Error(`Lichess user lookup failed (${response.status})`);
  }

  const text = await response.text();
  const lines = text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

  const results: ExternalGameSummary[] = [];
  for (const line of lines) {
    const item = JSON.parse(line) as LichessNdjsonGame;
    if (!item.pgn || (item.variant && item.variant !== 'standard')) {
      continue;
    }
    const result =
      item.winner === 'white'
        ? '1-0'
        : item.winner === 'black'
          ? '0-1'
          : item.status === 'draw' || item.status === 'stalemate'
            ? '1/2-1/2'
            : '*';

    results.push({
      id: item.id,
      source: 'lichess',
      white: item.players?.white?.user?.name ?? 'White',
      black: item.players?.black?.user?.name ?? 'Black',
      whiteElo: item.players?.white?.rating,
      blackElo: item.players?.black?.rating,
      result,
      date: formatDateIso(item.createdAt),
      speed: item.speed,
      url: `https://lichess.org/${item.id}`,
      pgn: item.pgn,
    });
  }

  return results;
}

interface ChessComArchiveResponse {
  archives?: string[];
}

interface ChessComGameItem {
  url?: string;
  pgn?: string;
  end_time?: number;
  time_class?: string;
  rules?: string;
  white?: { username?: string; rating?: number; result?: string };
  black?: { username?: string; rating?: number; result?: string };
}

interface ChessComMonthResponse {
  games?: ChessComGameItem[];
}

function deriveChessComResult(item: ChessComGameItem): string {
  if (item.white?.result === 'win') {
    return '1-0';
  }
  if (item.black?.result === 'win') {
    return '0-1';
  }
  if (item.pgn) {
    try {
      const parsed = parsePgnOrFen(item.pgn);
      if (parsed.headers['Result']) {
        return parsed.headers['Result'];
      }
    } catch {
      // Fallback below
    }
  }
  return '1/2-1/2';
}

/**
 * Fetches recent public standard games for a Chess.com username via PubAPI.
 */
export async function fetchChessComUserGames(
  username: string,
  max = 15,
  fetchImpl: typeof fetch = fetch,
): Promise<ExternalGameSummary[]> {
  const clean = encodeURIComponent(username.trim().toLowerCase());
  const archivesRes = await fetchImpl(`https://api.chess.com/pub/player/${clean}/games/archives`);
  if (!archivesRes.ok) {
    throw new Error(`Chess.com archive lookup failed (${archivesRes.status})`);
  }

  const archivesJson = (await archivesRes.json()) as ChessComArchiveResponse;
  const archiveUrls = archivesJson.archives ?? [];
  if (archiveUrls.length === 0) {
    return [];
  }

  const recentArchives = archiveUrls.slice(-2).reverse();
  const collected: ExternalGameSummary[] = [];

  for (const archiveUrl of recentArchives) {
    const monthRes = await fetchImpl(archiveUrl);
    if (!monthRes.ok) {
      continue;
    }
    const monthJson = (await monthRes.json()) as ChessComMonthResponse;
    const games = [...(monthJson.games ?? [])].reverse();

    for (const item of games) {
      if (!item.pgn || !item.url || (item.rules && item.rules !== 'chess')) {
        continue;
      }
      const idMatch = item.url.match(/\/(\d+)$/);
      const id = idMatch?.[1] ?? item.url;
      collected.push({
        id,
        source: 'chesscom',
        white: item.white?.username ?? 'White',
        black: item.black?.username ?? 'Black',
        whiteElo: item.white?.rating,
        blackElo: item.black?.rating,
        result: deriveChessComResult(item),
        date: formatDateIso(item.end_time ? item.end_time * 1000 : undefined),
        speed: item.time_class,
        url: item.url,
        pgn: item.pgn,
      });
      if (collected.length >= max) {
        return collected;
      }
    }
  }

  return collected;
}

/**
 * Attempts to find a specific Chess.com game by ID across the player's recent archives.
 */
export async function findChessComGameById(
  username: string,
  gameId: string,
  fetchImpl: typeof fetch = fetch,
): Promise<ExternalGameSummary | null> {
  const clean = encodeURIComponent(username.trim().toLowerCase());
  const archivesRes = await fetchImpl(`https://api.chess.com/pub/player/${clean}/games/archives`);
  if (!archivesRes.ok) {
    throw new Error(`Chess.com archive lookup failed (${archivesRes.status})`);
  }

  const archivesJson = (await archivesRes.json()) as ChessComArchiveResponse;
  const archiveUrls = [...(archivesJson.archives ?? [])].reverse().slice(0, 6);

  for (const archiveUrl of archiveUrls) {
    const monthRes = await fetchImpl(archiveUrl);
    if (!monthRes.ok) {
      continue;
    }
    const monthJson = (await monthRes.json()) as ChessComMonthResponse;
    const found = (monthJson.games ?? []).find((g) => g.url?.endsWith(`/${gameId}`) && g.pgn);
    if (found && found.pgn && found.url) {
      return {
        id: gameId,
        source: 'chesscom',
        white: found.white?.username ?? 'White',
        black: found.black?.username ?? 'Black',
        whiteElo: found.white?.rating,
        blackElo: found.black?.rating,
        result: deriveChessComResult(found),
        date: formatDateIso(found.end_time ? found.end_time * 1000 : undefined),
        speed: found.time_class,
        url: found.url,
        pgn: found.pgn,
      };
    }
  }

  return null;
}
