import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Color, GameOverState, MoveRecord } from '@chess/chess-core';
import type { BasicGameReview } from '@chess/review-core';

export type StoredGameMode = 'bot' | 'pass-and-play' | 'imported';

export interface StoredGame {
  id: string;
  createdAt: string;
  mode: StoredGameMode;
  source?: 'local' | 'lichess' | 'chesscom';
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
}

interface ChessReviewDb extends DBSchema {
  games: {
    key: string;
    value: StoredGame;
    indexes: { 'by-created': string };
  };
}

let dbPromise: Promise<IDBPDatabase<ChessReviewDb>> | null = null;

function getDb(): Promise<IDBPDatabase<ChessReviewDb>> {
  if (!dbPromise) {
    dbPromise = openDB<ChessReviewDb>('chess-review-game', 1, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('games')) {
          const store = db.createObjectStore('games', { keyPath: 'id' });
          store.createIndex('by-created', 'createdAt');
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
  await db.put('games', { ...existing, review });
}

export async function deleteGame(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('games', id);
}
