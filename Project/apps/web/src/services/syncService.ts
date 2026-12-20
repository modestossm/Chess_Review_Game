import { parsePgnOrFen } from '@chess/chess-core';
import type { BasicGameReview } from '@chess/review-core';
import {
  apiClient,
  type ApiGame,
  type ApiSharedReviewResponse,
  type CreateRemoteGameInput,
} from './apiClient';
import {
  getGame,
  listGames,
  saveGame,
  updateGameFavorite,
  updateGameReview,
  updateGameSyncMeta,
  type StoredGame,
  type StoredGameMode,
} from './storage';

function toCreatePayload(game: StoredGame): CreateRemoteGameInput {
  return {
    clientId: game.id,
    white: game.whiteName,
    black: game.blackName,
    result: game.gameOver.result,
    pgn: game.pgn,
    startingFen: game.startingFen,
    finalFen: game.finalFen,
    mode: game.mode,
    source: game.source ?? 'local',
    humanColor: game.humanColor ?? null,
    botElo: game.botElo ?? null,
    isFavorite: Boolean(game.isFavorite),
    playedAt: game.createdAt,
  };
}

function normalizeStoredMode(mode: string): StoredGameMode {
  if (mode === 'bot' || mode === 'pass-and-play' || mode === 'imported' || mode === 'online') {
    return mode;
  }
  return 'imported';
}

function normalizeStoredSource(source: string): StoredGame['source'] {
  if (source === 'lichess' || source === 'chesscom' || source === 'local' || source === 'online') {
    return source;
  }
  return 'local';
}

export function remoteGameToStoredGame(
  remote: ApiGame,
  existing?: StoredGame,
): StoredGame {
  let moves = existing?.moves ?? [];
  let gameOver = existing?.gameOver;
  if (!existing) {
    try {
      const parsed = parsePgnOrFen(remote.pgn);
      moves = parsed.moves;
      gameOver = parsed.gameOver;
    } catch {
      moves = [];
    }
  }

  return {
    id: existing?.id ?? remote.clientId ?? remote.id,
    createdAt: remote.playedAt || remote.createdAt,
    mode: normalizeStoredMode(remote.mode),
    source: normalizeStoredSource(remote.source),
    whiteName: remote.white,
    blackName: remote.black,
    humanColor: remote.humanColor ?? undefined,
    botElo: remote.botElo ?? undefined,
    startingFen: remote.startingFen,
    finalFen: remote.finalFen,
    pgn: remote.pgn,
    moves,
    gameOver: gameOver ?? {
      isOver: remote.result !== '*',
      result: remote.result,
      reason: null,
      winner: remote.result === '1-0' ? 'w' : remote.result === '0-1' ? 'b' : null,
    },
    review: existing?.review,
    remoteId: remote.id,
    syncedAt: new Date().toISOString(),
    reviewStatus: remote.reviewStatus,
    shareId: existing?.shareId,
    isShared: existing?.isShared,
    isFavorite: remote.isFavorite ?? existing?.isFavorite ?? false,
  };
}

export function sharedResponseToStoredGame(shared: ApiSharedReviewResponse): StoredGame {
  let moves: StoredGame['moves'] = [];
  let gameOver: StoredGame['gameOver'] = {
    isOver: shared.game.result !== '*',
    result: shared.game.result,
    reason: null,
    winner: shared.game.result === '1-0' ? 'w' : shared.game.result === '0-1' ? 'b' : null,
  };
  try {
    const parsed = parsePgnOrFen(shared.game.pgn);
    moves = parsed.moves;
    gameOver = parsed.gameOver;
  } catch {
    // Fallback to metadata-only summary
  }

  return {
    id: `shared-${shared.review.shareId ?? shared.game.id}`,
    createdAt: shared.game.playedAt,
    mode: normalizeStoredMode(shared.game.mode),
    source: normalizeStoredSource(shared.game.source),
    whiteName: shared.game.white,
    blackName: shared.game.black,
    humanColor: shared.game.humanColor ?? undefined,
    botElo: shared.game.botElo ?? undefined,
    startingFen: shared.game.startingFen,
    finalFen: shared.game.finalFen,
    pgn: shared.game.pgn,
    moves,
    gameOver,
    review: shared.review.data,
    remoteId: shared.game.id,
    reviewStatus: 'completed',
    shareId: shared.review.shareId,
    isShared: shared.review.isPublic,
    sharedAiReport: shared.review.sharedAiReport ?? null,
  };
}

export async function importLocalGamesToServer(): Promise<{
  importedGames: number;
  uploadedReviews: number;
}> {
  const localGames = await listGames();
  const unsynced = localGames.filter((g) => !g.remoteId);

  let importedGames = 0;
  if (unsynced.length > 0) {
    for (let i = 0; i < unsynced.length; i += 100) {
      const chunk = unsynced.slice(i, i + 100);
      const res = await apiClient.importGamesBatch(chunk.map(toCreatePayload));
      importedGames += res.imported;

      const byClientId = new Map<string, ApiGame>();
      for (const remote of res.games) {
        if (remote.clientId) {
          byClientId.set(remote.clientId, remote);
        }
      }

      for (const local of chunk) {
        const matched = byClientId.get(local.id);
        if (matched) {
          await updateGameSyncMeta(local.id, {
            remoteId: matched.id,
            syncedAt: new Date().toISOString(),
            reviewStatus: matched.reviewStatus,
          });
        }
      }
    }
  }

  // Upload any local reviews for synced games that are still pending remotely
  const refreshedLocal = await listGames();
  let uploadedReviews = 0;
  for (const game of refreshedLocal) {
    if (game.remoteId && game.review && game.reviewStatus !== 'completed') {
      try {
        await apiClient.saveReview(game.remoteId, game.review);
        await updateGameSyncMeta(game.id, {
          reviewStatus: 'completed',
          syncedAt: new Date().toISOString(),
        });
        uploadedReviews += 1;
      } catch {
        // Ignore individual review upload failure; can retry later
      }
    }
  }

  return { importedGames, uploadedReviews };
}

export async function pullGamesFromServer(): Promise<StoredGame[]> {
  const localGames = await listGames();
  const byRemoteId = new Map<string, StoredGame>();
  const byId = new Map<string, StoredGame>();

  for (const local of localGames) {
    byId.set(local.id, local);
    if (local.remoteId) {
      byRemoteId.set(local.remoteId, local);
    }
  }

  const { games: remoteGames } = await apiClient.listGames(100, 0);
  for (const remote of remoteGames) {
    const existing =
      byRemoteId.get(remote.id) ??
      (remote.clientId ? byId.get(remote.clientId) : undefined) ??
      byId.get(remote.id);
    const merged = remoteGameToStoredGame(remote, existing);
    await saveGame(merged);
  }

  return listGames();
}

export async function syncGameCreated(game: StoredGame): Promise<StoredGame> {
  try {
    const { game: remote } = await apiClient.createGame(toCreatePayload(game));
    const syncedAt = new Date().toISOString();
    await updateGameSyncMeta(game.id, {
      remoteId: remote.id,
      syncedAt,
      reviewStatus: remote.reviewStatus,
    });
    return {
      ...game,
      remoteId: remote.id,
      syncedAt,
      reviewStatus: remote.reviewStatus,
    };
  } catch {
    return game;
  }
}

export async function syncGameFavorite(
  game: StoredGame,
  isFavorite: boolean,
  isAuthenticated: boolean,
): Promise<StoredGame> {
  const updatedLocal = (await updateGameFavorite(game.id, isFavorite)) ?? {
    ...game,
    isFavorite,
  };

  if (!isAuthenticated) {
    return updatedLocal;
  }

  try {
    let target = updatedLocal;
    if (!target.remoteId) {
      target = await syncGameCreated(updatedLocal);
    }
    if (target.remoteId) {
      await apiClient.setGameFavorite(target.remoteId, isFavorite);
    }
    return { ...target, isFavorite };
  } catch {
    return updatedLocal;
  }
}

export async function syncReviewSaved(
  localGameId: string,
  review: BasicGameReview,
): Promise<StoredGame | undefined> {
  let game = await getGame(localGameId);
  if (!game) {
    return undefined;
  }

  try {
    if (!game.remoteId) {
      game = await syncGameCreated(game);
    }
    if (!game.remoteId) {
      return game;
    }
    const { review: saved } = await apiClient.saveReview(game.remoteId, review);
    const syncedAt = new Date().toISOString();
    await updateGameSyncMeta(game.id, {
      reviewStatus: 'completed',
      syncedAt,
      shareId: saved.shareId,
      isShared: saved.isPublic,
    });
    return {
      ...game,
      review,
      reviewStatus: 'completed',
      syncedAt,
      shareId: saved.shareId,
      isShared: saved.isPublic,
    };
  } catch {
    return game;
  }
}

export async function fetchRemoteReviewIfNeeded(
  game: StoredGame,
): Promise<{ review: BasicGameReview; shareId: string | null; isShared: boolean } | null> {
  if (game.review || !game.remoteId) {
    return null;
  }
  try {
    const { review: remoteReview } = await apiClient.getReview(game.remoteId);
    await updateGameReview(game.id, remoteReview.data);
    await updateGameSyncMeta(game.id, {
      reviewStatus: 'completed',
      syncedAt: new Date().toISOString(),
      shareId: remoteReview.shareId,
      isShared: remoteReview.isPublic,
    });
    return {
      review: remoteReview.data,
      shareId: remoteReview.shareId,
      isShared: remoteReview.isPublic,
    };
  } catch {
    return null;
  }
}
