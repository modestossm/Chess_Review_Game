import { useEffect, useState } from 'react';
import { readJsonStorage, writeJsonStorage } from '../../services/clientStorage';
import { listGames, type StoredGame } from '../../services/storage';
import { BOT_CATALOG } from './botCatalog';

export const DEFAULT_BOT_ID = 'bot-800';
const BOT_VICTORIES_STORAGE_KEY = 'chess-review-bot-victories-v1';
const SELECTED_BOT_STORAGE_KEY = 'chess-review-selected-bot-v1';

export type BotVictoriesMap = Record<number, number>;

const listeners = new Set<() => void>();
let memoryVictories: BotVictoriesMap = {};
let memorySelectedBotId: string | null = null;

function isValidCatalogBotId(id: unknown): id is string {
  return typeof id === 'string' && BOT_CATALOG.some((spec) => spec.id === id);
}

export function getNextCatalogBotId(botId: string): string {
  const index = BOT_CATALOG.findIndex((spec) => spec.id === botId);
  if (index === -1) return DEFAULT_BOT_ID;
  return BOT_CATALOG[Math.min(index + 1, BOT_CATALOG.length - 1)]!.id;
}

export function readSelectedBotId(): string {
  const fromStorage = readJsonStorage<unknown>(SELECTED_BOT_STORAGE_KEY);
  if (isValidCatalogBotId(fromStorage)) {
    memorySelectedBotId = fromStorage;
    return fromStorage;
  }
  if (isValidCatalogBotId(memorySelectedBotId)) {
    return memorySelectedBotId;
  }
  return DEFAULT_BOT_ID;
}

export function writeSelectedBotId(botId: string): string {
  const normalized = isValidCatalogBotId(botId) ? botId : DEFAULT_BOT_ID;
  memorySelectedBotId = normalized;
  writeJsonStorage(SELECTED_BOT_STORAGE_KEY, normalized);
  return normalized;
}

export function advanceSelectedBotAfterVictory(defeatedBotId: string): string {
  return writeSelectedBotId(getNextCatalogBotId(defeatedBotId));
}

export function resetMemorySelectedBotId(): void {
  memorySelectedBotId = null;
}

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

function normalizeMap(raw: unknown): BotVictoriesMap {
  if (!raw || typeof raw !== 'object') return {};
  const result: BotVictoriesMap = {};
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    const elo = Number(k);
    const count = typeof v === 'number' && Number.isFinite(v) ? Math.floor(v) : 0;
    if (Number.isFinite(elo) && elo > 0 && count > 0) {
      result[elo] = count;
    }
  }
  return result;
}

export function readStoredBotVictories(): BotVictoriesMap {
  const fromStorage = normalizeMap(readJsonStorage<unknown>(BOT_VICTORIES_STORAGE_KEY));
  return mergeBotVictories(memoryVictories, fromStorage);
}

export function resetMemoryBotVictories(): void {
  memoryVictories = {};
}

export function countBotVictoriesFromGames(games: StoredGame[]): BotVictoriesMap {
  const counts: BotVictoriesMap = {};
  for (const game of games) {
    if (game.mode !== 'bot' || typeof game.botElo !== 'number') continue;
    const humanColor = game.humanColor ?? 'w';
    if (game.gameOver.winner && game.gameOver.winner === humanColor) {
      counts[game.botElo] = (counts[game.botElo] ?? 0) + 1;
    }
  }
  return counts;
}

export function mergeBotVictories(
  stored: BotVictoriesMap,
  fromHistory: BotVictoriesMap,
): BotVictoriesMap {
  const merged: BotVictoriesMap = { ...stored };
  for (const [eloStr, count] of Object.entries(fromHistory)) {
    const elo = Number(eloStr);
    merged[elo] = Math.max(merged[elo] ?? 0, count);
  }
  return merged;
}

export function recordBotVictory(elo: number): BotVictoriesMap {
  if (!Number.isFinite(elo) || elo <= 0) {
    return readStoredBotVictories();
  }
  const current = readStoredBotVictories();
  const next: BotVictoriesMap = {
    ...current,
    [elo]: (current[elo] ?? 0) + 1,
  };
  memoryVictories = next;
  writeJsonStorage(BOT_VICTORIES_STORAGE_KEY, next);
  notify();
  return next;
}

export async function loadMergedBotVictories(): Promise<BotVictoriesMap> {
  const stored = readStoredBotVictories();
  try {
    const games = await listGames();
    const fromHistory = countBotVictoriesFromGames(games);
    const merged = mergeBotVictories(stored, fromHistory);
    // Persist retroactive history wins so deleting a game later keeps the badge
    let changed = false;
    for (const [eloStr, count] of Object.entries(merged)) {
      if ((stored[Number(eloStr)] ?? 0) < count) {
        changed = true;
        break;
      }
    }
    if (changed) {
      writeJsonStorage(BOT_VICTORIES_STORAGE_KEY, merged);
    }
    return merged;
  } catch {
    return stored;
  }
}

export function countDefeatedCatalogBots(victories: BotVictoriesMap): number {
  let count = 0;
  for (const spec of BOT_CATALOG) {
    if ((victories[spec.elo] ?? 0) > 0) {
      count += 1;
    }
  }
  return count;
}

export function useBotVictories(): {
  victoriesByElo: BotVictoriesMap;
  defeatedCount: number;
  totalBots: number;
} {
  const [victoriesByElo, setVictoriesByElo] = useState<BotVictoriesMap>(() =>
    readStoredBotVictories(),
  );

  useEffect(() => {
    let alive = true;
    const refresh = () => {
      void loadMergedBotVictories().then((merged) => {
        if (alive) {
          setVictoriesByElo(merged);
        }
      });
    };
    refresh();
    listeners.add(refresh);
    return () => {
      alive = false;
      listeners.delete(refresh);
    };
  }, []);

  return {
    victoriesByElo,
    defeatedCount: countDefeatedCatalogBots(victoriesByElo),
    totalBots: BOT_CATALOG.length,
  };
}
