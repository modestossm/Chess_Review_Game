import type { UciTransport } from './types.js';

function toWorkerError(event: ErrorEvent | MessageEvent<unknown>, fallbackMessage: string): Error {
  if ('error' in event && event.error instanceof Error) {
    return event.error;
  }
  if ('message' in event && typeof event.message === 'string' && event.message.trim()) {
    return new Error(event.message);
  }
  return new Error(fallbackMessage);
}

/**
 * Creates a UciTransport backed by a browser Web Worker running Stockfish (WASM or ASM.js).
 */
export function createWebWorkerTransport(workerUrl: string): UciTransport {
  const listeners = new Set<(line: string) => void>();
  const errorListeners = new Set<(error: Error) => void>();
  let fatalError: Error | null = null;
  let worker: Worker | null = null;

  const emitError = (error: Error) => {
    if (fatalError) {
      return;
    }
    fatalError = error;
    for (const listener of errorListeners) {
      listener(error);
    }
  };

  try {
    worker = new Worker(workerUrl);
  } catch (err) {
    fatalError = err instanceof Error ? err : new Error(String(err));
  }

  if (worker) {
    worker.onmessage = (event: MessageEvent<unknown>) => {
      const payload = typeof event.data === 'string' ? event.data : String(event.data ?? '');
      for (const rawLine of payload.split('\n')) {
        const line = rawLine.trim();
        if (!line) {
          continue;
        }
        for (const listener of listeners) {
          listener(line);
        }
      }
    };

    worker.onerror = (event: ErrorEvent) => {
      event.preventDefault?.();
      emitError(toWorkerError(event, `Stockfish worker crashed (${workerUrl})`));
    };

    worker.onmessageerror = (event: MessageEvent<unknown>) => {
      emitError(toWorkerError(event, `Stockfish worker message error (${workerUrl})`));
    };
  }

  return {
    send(command: string) {
      if (fatalError || !worker) {
        emitError(fatalError ?? new Error('Stockfish worker is unavailable'));
        return;
      }
      try {
        worker.postMessage(command);
      } catch (err) {
        emitError(err instanceof Error ? err : new Error(String(err)));
      }
    },
    onMessage(listener: (line: string) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    onError(listener: (error: Error) => void) {
      errorListeners.add(listener);
      if (fatalError) {
        queueMicrotask(() => {
          if (fatalError && errorListeners.has(listener)) {
            listener(fatalError);
          }
        });
      }
      return () => {
        errorListeners.delete(listener);
      };
    },
    terminate() {
      listeners.clear();
      errorListeners.clear();
      worker?.terminate();
      worker = null;
    },
  };
}
