import type { UciTransport } from './types.js';

/**
 * Creates a UciTransport backed by a browser Web Worker running Stockfish WASM.
 */
export function createWebWorkerTransport(workerUrl: string): UciTransport {
  const worker = new Worker(workerUrl);
  const listeners = new Set<(line: string) => void>();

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

  return {
    send(command: string) {
      worker.postMessage(command);
    },
    onMessage(listener: (line: string) => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    terminate() {
      listeners.clear();
      worker.terminate();
    },
  };
}
