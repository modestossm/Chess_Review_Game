export type SideToMove = 'w' | 'b';

/**
 * Transport abstraction for UCI communication (Web Worker in browser, stdio sidecar in desktop).
 */
export interface UciTransport {
  send(command: string): void;
  onMessage(listener: (line: string) => void): () => void;
  onError?(listener: (error: Error) => void): () => void;
  terminate(): void;
}

export interface UciEngineOptions {
  /** Hash table size in MB (e.g. 8–16 MB on low-memory mobile devices). */
  hashMb?: number;
  /** Maximum time to wait for `uciok` / `readyok` handshake before failing. */
  initTimeoutMs?: number;
  /** Default maximum time to wait for a `go` search to finish before failing. */
  commandTimeoutMs?: number;
}

/**
 * Engine score always normalized to White's perspective:
 * positive = White better, negative = Black better.
 */
export type NormalizedScore =
  | { type: 'cp'; value: number }
  | { type: 'mate'; value: number };

export interface EngineLine {
  multipv: number;
  depth: number;
  score: NormalizedScore;
  pv: string[];
  bestMove: string;
  isBound?: boolean;
}

export interface PositionAnalysis {
  fen: string;
  depth: number;
  lines: EngineLine[];
  bestMove: string | null;
}

export interface AnalyzeOptions {
  depth?: number;
  movetimeMs?: number;
  multiPv?: number;
  timeoutMs?: number;
  signal?: AbortSignal;
}

export type BotTierKey =
  | 'beginner'
  | 'casual'
  | 'club'
  | 'advanced'
  | 'master'
  | 'grandmaster';

export type BotStrategy = 'multipv-sample' | 'uci-elo' | 'full';

export interface BotProfile {
  id: string;
  elo: number;
  tierKey: BotTierKey;
  strategy: BotStrategy;
  depth: number;
  movetimeMs: number;
  multiPv: number;
  temperatureCp?: number;
  mistakeChance?: number;
  blunderChance?: number;
  mateSpotChance?: number;
}
