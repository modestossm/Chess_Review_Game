import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Color, GameOverState, MoveRecord } from '@chess/chess-core';
import type { BasicGameReview } from '@chess/review-core';

export type StoredGameMode = 'bot' | 'pass-and-play' | 'imported' | 'online';

export interface StoredGame {
  id: string;
  createdAt: string;
  mode: StoredGameMode;
  source?: 'local' | 'lichess' | 'chesscom' | 'online';
  whiteName: string;
  blackName: string;
  humanColor?: Color;
  botElo?: number;
  startingFen: string;
  finalFen: string;
  pgn: string;
  moves: MoveRecord[];
  gameOver: GameOverState;
  review?: BasicGameReview;
  remoteId?: string;
  syncedAt?: string;
  reviewStatus?: 'pending' | 'completed';
  shareId?: string | null;
  isShared?: boolean;
}

export interface CachedAiExplanation {
  key: string;
  text: string;
  model: string;
  provider: string;
  engineEval: string;
  createdAt: string;
}

interface ChessReviewDb extends DBSchema {
  games: {
    key: string;
    value: StoredGame;
    indexes: { 'by-created': string };
  };
  aiCache: {
    key: string;
    value: CachedAiExplanation;
  };
}

let dbPromise: Promise<IDBPDatabase<ChessReviewDb>> | null = null;

function getDb(): Promise<IDBPDatabase<ChessReviewDb>> {
  if (!dbPromise) {
    dbPromise = openDB<ChessReviewDb>('chess-review-game', 2, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('games')) {
          const store = db.createObjectStore('games', { keyPath: 'id' });
          store.createIndex('by-created', 'createdAt');
        }
        if (!db.objectStoreNames.contains('aiCache')) {
          db.createObjectStore('aiCache', { keyPath: 'key' });
        }
      },
    });
  }
  return dbPromise;
}

export async function saveGame(game: StoredGame): Promise<void> {
  const db = await getDb();
  await db.put('games', game);
}

export async function getGame(id: string): Promise<StoredGame | undefined> {
  const db = await getDb();
  return db.get('games', id);
}

export async function listGames(): Promise<StoredGame[]> {
  const db = await getDb();
  const all = await db.getAllFromIndex('games', 'by-created');
  return all.reverse();
}

export async function updateGameReview(id: string, review: BasicGameReview): Promise<void> {
  const db = await getDb();
  const existing = await db.get('games', id);
  if (!existing) {
    return;
  }
  await db.put('games', { ...existing, review, reviewStatus: 'completed' });
}

export async function updateGameSyncMeta(
  id: string,
  patch: Partial<Pick<StoredGame, 'remoteId' | 'syncedAt' | 'reviewStatus' | 'shareId' | 'isShared'>>,
): Promise<void> {
  const db = await getDb();
  const existing = await db.get('games', id);
  if (!existing) {
    return;
  }
  await db.put('games', { ...existing, ...patch });
}

export async function deleteGame(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('games', id);
}

export async function getCachedAiExplanation(
  key: string,
): Promise<CachedAiExplanation | undefined> {
  const db = await getDb();
  return db.get('aiCache', key);
}

export async function saveCachedAiExplanation(entry: CachedAiExplanation): Promise<void> {
  const db = await getDb();
  await db.put('aiCache', entry);
}

export async function clearAiExplanationCache(): Promise<void> {
  const db = await getDb();
  await db.clear('aiCache');
}
