import { useEffect, useState } from 'react';
import { BOT_CATALOG, getBotVisualByElo, type BotVisualSpec } from './botCatalog';

const portraitCache = new Map<number, string>();
const listeners = new Set<() => void>();
let batchPromise: Promise<void> | null = null;
const singlePromises = new Map<number, Promise<string | null>>();

function notify(): void {
  for (const listener of listeners) {
    listener();
  }
}

export function getCachedBotPortrait(elo?: number): string | null {
  if (elo === undefined) return null;
  return portraitCache.get(elo) ?? null;
}

export function setCachedBotPortrait(elo: number, dataUrl: string): void {
  portraitCache.set(elo, dataUrl);
  notify();
}

export function subscribeBotPortraits(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export function requestBotPortrait(elo?: number): Promise<string | null> {
  if (elo === undefined) return Promise.resolve(null);
  const existing = portraitCache.get(elo);
  if (existing) return Promise.resolve(existing);

  const spec = getBotVisualByElo(elo);
  if (!spec) return Promise.resolve(null);

  const inFlight = singlePromises.get(elo);
  if (inFlight) return inFlight;

  const promise = import('./three/botPortraitRenderer')
    .then((mod) => mod.renderBotPortraitSnapshot(spec))
    .then((url) => {
      if (url) {
        setCachedBotPortrait(elo, url);
      }
      return url;
    })
    .catch(() => null)
    .finally(() => {
      singlePromises.delete(elo);
    });

  singlePromises.set(elo, promise);
  return promise;
}

export function requestAllBotPortraits(): Promise<void> {
  const missing = BOT_CATALOG.filter((spec) => !portraitCache.has(spec.elo));
  if (missing.length === 0) return Promise.resolve();
  if (batchPromise) return batchPromise;

  batchPromise = import('./three/botPortraitRenderer')
    .then((mod) =>
      mod.renderBotPortraitBatch(missing, (spec: BotVisualSpec, url: string) => {
        setCachedBotPortrait(spec.elo, url);
      }),
    )
    .catch(() => {
      // Fallback gracefully when WebGL is unavailable
    })
    .finally(() => {
      batchPromise = null;
    });

  return batchPromise;
}

export function useBotPortrait(elo?: number): string | null {
  const [url, setUrl] = useState<string | null>(() => getCachedBotPortrait(elo));

  useEffect(() => {
    setUrl(getCachedBotPortrait(elo));
    const unsub = subscribeBotPortraits(() => {
      setUrl(getCachedBotPortrait(elo));
    });
    if (elo !== undefined && !getCachedBotPortrait(elo)) {
      void requestBotPortrait(elo);
    }
    return unsub;
  }, [elo]);

  return url;
}

export function useAllBotPortraits(): Record<number, string> {
  const [map, setMap] = useState<Record<number, string>>(() => {
    const init: Record<number, string> = {};
    for (const [elo, dataUrl] of portraitCache.entries()) {
      init[elo] = dataUrl;
    }
    return init;
  });

  useEffect(() => {
    const sync = () => {
      const next: Record<number, string> = {};
      for (const [elo, dataUrl] of portraitCache.entries()) {
        next[elo] = dataUrl;
      }
      setMap(next);
    };
    const unsub = subscribeBotPortraits(sync);
    void requestAllBotPortraits();
    return unsub;
  }, []);

  return map;
}
