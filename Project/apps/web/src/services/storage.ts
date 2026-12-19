import { openDB, type DBSchema, type IDBPDatabase } from 'idb';
import type { Color, GameOverState, MoveRecord } from '@chess/chess-core';
import type { BasicGameReview, StudyLesson } from '@chess/review-core';
import type {
  HolisticCoverageMode,
  HolisticFollowUpItem,
  HolisticAiReport,
  SharedHolisticAiReport,
} from './aiCoach';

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
  sharedAiReport?: SharedHolisticAiReport | null;
}

export interface CachedAiExplanation {
  key: string;
  text: string;
  model: string;
  provider: string;
  engineEval: string;
  createdAt: string;
}

export interface CachedHolisticAiReport {
  key: string;
  gameId: string;
  reviewDepth: number;
  reviewAnalyzedAt: string;
  report: HolisticAiReport;
  followUps: HolisticFollowUpItem[];
  model: string;
  provider: string;
  tone: 'didactic' | 'casual';
  coverageMode: HolisticCoverageMode;
  locale: 'pt-BR' | 'en';
  createdAt: string;
}

export interface SavedStudyLessonEntry {
  id: string;
  lesson: StudyLesson;
  model?: string;
  provider?: string;
  locale: 'pt-BR' | 'en';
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
  holisticAiReports: {
    key: string;
    value: CachedHolisticAiReport;
    indexes: { 'by-game': string };
  };
  studyLessons: {
    key: string;
    value: SavedStudyLessonEntry;
    indexes: { 'by-created': string };
  };
}

let dbPromise: Promise<IDBPDatabase<ChessReviewDb>> | null = null;

function getDb(): Promise<IDBPDatabase<ChessReviewDb>> {
  if (!dbPromise) {
    dbPromise = openDB<ChessReviewDb>('chess-review-game', 4, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('games')) {
          const store = db.createObjectStore('games', { keyPath: 'id' });
          store.createIndex('by-created', 'createdAt');
        }
        if (!db.objectStoreNames.contains('aiCache')) {
          db.createObjectStore('aiCache', { keyPath: 'key' });
        }
        if (!db.objectStoreNames.contains('holisticAiReports')) {
          const reports = db.createObjectStore('holisticAiReports', { keyPath: 'key' });
          reports.createIndex('by-game', 'gameId');
        }
        if (!db.objectStoreNames.contains('studyLessons')) {
          const studies = db.createObjectStore('studyLessons', { keyPath: 'id' });
          studies.createIndex('by-created', 'createdAt');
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

export async function getCachedHolisticReport(
  key: string,
): Promise<CachedHolisticAiReport | undefined> {
  const db = await getDb();
  return db.get('holisticAiReports', key);
}

export async function getLatestHolisticReportForGame(
  gameId: string,
): Promise<CachedHolisticAiReport | undefined> {
  const db = await getDb();
  const entries = await db.getAllFromIndex('holisticAiReports', 'by-game', gameId);
  if (entries.length === 0) return undefined;
  entries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
  return entries[0];
}

export async function saveCachedHolisticReport(entry: CachedHolisticAiReport): Promise<void> {
  const db = await getDb();
  await db.put('holisticAiReports', entry);
}

export async function deleteHolisticReport(key: string): Promise<void> {
  const db = await getDb();
  await db.delete('holisticAiReports', key);
}

export async function listSavedStudyLessons(): Promise<SavedStudyLessonEntry[]> {
  const db = await getDb();
  const entries = await db.getAllFromIndex('studyLessons', 'by-created');
  return entries.reverse();
}

export async function saveStudyLesson(entry: SavedStudyLessonEntry): Promise<void> {
  const db = await getDb();
  await db.put('studyLessons', entry);
}

export async function deleteStudyLesson(id: string): Promise<void> {
  const db = await getDb();
  await db.delete('studyLessons', id);
}
