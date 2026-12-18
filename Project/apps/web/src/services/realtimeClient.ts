import type { Color, MoveRecord, PieceType, Square } from '@chess/chess-core';

export type TimeControlKey = '1+0' | '2+1' | '3+2' | '5+0' | '10+0' | '15+10' | 'unlimited';
export type TimeControlCategory = 'bullet' | 'blitz' | 'rapid' | 'casual';
export type MatchStatus = 'waiting' | 'in_progress' | 'aborted' | 'finished' | 'abandoned';

export interface OnlineMatchSeat {
  key: string;
  name: string;
  isGuest: boolean;
  elo?: number;
  connected: boolean;
}

export interface OnlineMatchState {
  id: string;
  roomCode: string;
  kind: 'private' | 'ranked';
  timeControlKey: TimeControlKey;
  category: TimeControlCategory;
  initialTimeMs: number | null;
  incrementMs: number;
  status: MatchStatus;
  result: string;
  terminationReason: string | null;
  white: OnlineMatchSeat;
  black: OnlineMatchSeat | null;
  startingFen: string;
  currentFen: string;
  pgn: string;
  moves: MoveRecord[];
  turn: Color;
  whiteTimeMs: number | null;
  blackTimeMs: number | null;
  drawOfferFrom: Color | null;
  rematchOfferFrom: Color | null;
  rematchRoomCode: string | null;
  savedGameId: string | null;
  ratingChanges: {
    white?: { before: number; after: number; delta: number };
    black?: { before: number; after: number; delta: number };
  } | null;
  serverNow: number;
}

export interface GuestSession {
  guestId: string;
  displayName: string;
  token: string;
}

export interface RatingHistoryItem {
  id: string;
  matchId: string;
  category: string;
  eloBefore: number;
  eloAfter: number;
  delta: number;
  createdAt: string;
}

export interface UserRankingsResponse {
  ratings: Record<
    'bullet' | 'blitz' | 'rapid',
    {
      category: 'bullet' | 'blitz' | 'rapid';
      elo: number;
      gamesPlayed: number;
      wins: number;
      losses: number;
      draws: number;
    }
  >;
  history: RatingHistoryItem[];
}

export interface LeaderboardEntry {
  userId: string;
  displayName: string;
  category: 'bullet' | 'blitz' | 'rapid';
  elo: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
}

export type ServerWsMessage =
  | {
      type: 'connected';
      participant: { kind: 'user' | 'guest'; id: string; displayName: string };
    }
  | { type: 'pong'; serverNow: number }
  | { type: 'queue:waiting'; timeControlKey: TimeControlKey; elo: number; queueSize?: number }
  | { type: 'queue:left' }
  | { type: 'queue:matched'; match: OnlineMatchState }
  | { type: 'match:state'; match: OnlineMatchState }
  | { type: 'player:disconnected'; roomCode: string; playerKey: string; graceMs: number }
  | { type: 'player:reconnected'; roomCode: string; playerKey: string }
  | { type: 'rematch:created'; roomCode: string; match?: OnlineMatchState }
  | { type: 'error'; code: string; message: string };

const GUEST_SESSION_KEY = 'chess-review-guest-session';
const ACTIVE_ONLINE_ROOM_KEY = 'chess-review-active-online-room';

export function saveActiveOnlineRoomCode(roomCode: string | null): void {
  if (typeof window === 'undefined') return;
  try {
    if (!roomCode) {
      window.sessionStorage.removeItem(ACTIVE_ONLINE_ROOM_KEY);
    } else {
      window.sessionStorage.setItem(ACTIVE_ONLINE_ROOM_KEY, roomCode.trim().toUpperCase());
    }
  } catch {
    // Ignore storage quota issues
  }
}

export function loadActiveOnlineRoomCode(): string | null {
  if (typeof window === 'undefined') return null;
  try {
    const code = window.sessionStorage.getItem(ACTIVE_ONLINE_ROOM_KEY);
    return code ? code.trim().toUpperCase() : null;
  } catch {
    return null;
  }
}

export function loadSavedGuestSession(): GuestSession | null {
  if (typeof window === 'undefined') return null;
  try {
    const raw = window.localStorage.getItem(GUEST_SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as GuestSession;
    if (parsed?.token && parsed?.guestId) {
      return parsed;
    }
    return null;
  } catch {
    return null;
  }
}

export function saveGuestSession(session: GuestSession): void {
  if (typeof window === 'undefined') return;
  window.localStorage.setItem(GUEST_SESSION_KEY, JSON.stringify(session));
}

export async function ensureGuestSession(displayName?: string): Promise<GuestSession> {
  const existing = loadSavedGuestSession();
  if (existing) {
    return existing;
  }
  const response = await fetch('/api/realtime/guest-token', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(displayName?.trim() ? { displayName: displayName.trim() } : {}),
  });
  if (!response.ok) {
    throw new Error(`Failed to create guest session (${response.status})`);
  }
  const session = (await response.json()) as GuestSession;
  saveGuestSession(session);
  return session;
}

export async function createPrivateRoomApi(
  timeControlKey: TimeControlKey,
  guestToken?: string,
): Promise<OnlineMatchState> {
  const response = await fetch('/api/realtime/rooms', {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(guestToken ? { 'x-guest-token': guestToken } : {}),
    },
    body: JSON.stringify({ timeControlKey }),
  });
  if (!response.ok) {
    const errBody = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(errBody?.error?.message ?? `Failed to create room (${response.status})`);
  }
  const payload = (await response.json()) as { match: OnlineMatchState };
  return payload.match;
}

export async function joinPrivateRoomApi(
  roomCode: string,
  guestToken?: string,
): Promise<OnlineMatchState> {
  const response = await fetch(`/api/realtime/rooms/${encodeURIComponent(roomCode)}/join`, {
    method: 'POST',
    credentials: 'include',
    headers: {
      'Content-Type': 'application/json',
      ...(guestToken ? { 'x-guest-token': guestToken } : {}),
    },
    body: '{}',
  });
  if (!response.ok) {
    const errBody = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(errBody?.error?.message ?? `Failed to join room (${response.status})`);
  }
  const payload = (await response.json()) as { match: OnlineMatchState };
  return payload.match;
}

export async function listMyRoomsApi(guestToken?: string): Promise<OnlineMatchState[]> {
  const response = await fetch('/api/realtime/rooms/mine', {
    method: 'GET',
    credentials: 'include',
    headers: {
      ...(guestToken ? { 'x-guest-token': guestToken } : {}),
    },
  });
  if (!response.ok) {
    return [];
  }
  const payload = (await response.json()) as { rooms?: OnlineMatchState[] };
  return payload.rooms ?? [];
}

export async function cancelPrivateRoomApi(
  roomCode: string,
  guestToken?: string,
): Promise<void> {
  const response = await fetch(`/api/realtime/rooms/${encodeURIComponent(roomCode)}`, {
    method: 'DELETE',
    credentials: 'include',
    headers: {
      ...(guestToken ? { 'x-guest-token': guestToken } : {}),
    },
  });
  if (!response.ok) {
    const errBody = (await response.json().catch(() => null)) as {
      error?: { message?: string };
    } | null;
    throw new Error(errBody?.error?.message ?? `Failed to close room (${response.status})`);
  }
}

export async function getMyRankingsApi(): Promise<UserRankingsResponse> {
  const response = await fetch('/api/ranking/me', {
    credentials: 'include',
  });
  if (!response.ok) {
    throw new Error(`Failed to load rankings (${response.status})`);
  }
  return (await response.json()) as UserRankingsResponse;
}

export async function getLeaderboardApi(
  category: 'bullet' | 'blitz' | 'rapid',
  limit = 10,
): Promise<{ category: 'bullet' | 'blitz' | 'rapid'; entries: LeaderboardEntry[] }> {
  const response = await fetch(
    `/api/ranking/leaderboard?category=${encodeURIComponent(category)}&limit=${limit}`,
    {
      credentials: 'include',
    },
  );
  if (!response.ok) {
    throw new Error(`Failed to load leaderboard (${response.status})`);
  }
  return (await response.json()) as {
    category: 'bullet' | 'blitz' | 'rapid';
    entries: LeaderboardEntry[];
  };
}

export class RealtimeSocket {
  private ws: WebSocket | null = null;
  private closedByClient = false;
  private reconnectAttempts = 0;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private pingTimer: ReturnType<typeof setInterval> | null = null;
  private pendingMessages: string[] = [];

  constructor(
    private readonly tokenProvider: () => string | null,
    private readonly onMessage: (msg: ServerWsMessage) => void,
    private readonly onStatusChange: (connected: boolean) => void,
  ) {}

  connect(): void {
    this.closedByClient = false;
    this.openSocket();
  }

  private openSocket(): void {
    if (typeof window === 'undefined' || this.closedByClient) {
      return;
    }
    if (this.ws && (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)) {
      return;
    }

    const protocol = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
    const token = this.tokenProvider();
    const qs = token ? `?token=${encodeURIComponent(token)}` : '';
    const url = `${protocol}//${window.location.host}/ws${qs}`;

    const ws = new WebSocket(url);
    this.ws = ws;

    ws.onopen = () => {
      this.reconnectAttempts = 0;
      this.onStatusChange(true);
      this.startPing();
      while (this.pendingMessages.length > 0 && ws.readyState === WebSocket.OPEN) {
        const queued = this.pendingMessages.shift();
        if (queued) {
          ws.send(queued);
        }
      }
    };

    ws.onmessage = (event) => {
      try {
        const msg = JSON.parse(String(event.data)) as ServerWsMessage;
        this.onMessage(msg);
      } catch {
        // Ignore malformed server frame
      }
    };

    ws.onclose = () => {
      this.stopPing();
      this.onStatusChange(false);
      this.ws = null;
      if (!this.closedByClient) {
        const delay = Math.min(5000, 600 * Math.pow(1.6, this.reconnectAttempts));
        this.reconnectAttempts += 1;
        this.reconnectTimer = setTimeout(() => this.openSocket(), delay);
      }
    };

    ws.onerror = () => {
      // onclose handles reconnect
    };
  }

  private startPing(): void {
    this.stopPing();
    this.pingTimer = setInterval(() => {
      this.send({ type: 'ping' });
    }, 20_000);
  }

  private stopPing(): void {
    if (this.pingTimer) {
      clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  send(
    msg:
      | { type: 'ping' }
      | { type: 'room:join'; roomCode: string }
      | { type: 'room:leave'; roomCode?: string }
      | { type: 'queue:join'; timeControlKey: Exclude<TimeControlKey, 'unlimited'> }
      | { type: 'queue:leave' }
      | { type: 'move'; roomCode: string; from: Square; to: Square; promotion?: PieceType }
      | { type: 'resign'; roomCode: string }
      | { type: 'draw:offer' | 'draw:accept' | 'draw:decline'; roomCode: string }
      | { type: 'rematch:offer' | 'rematch:accept'; roomCode: string },
  ): boolean {
    const serialized = JSON.stringify(msg);
    if (!this.ws || this.ws.readyState !== WebSocket.OPEN) {
      if (msg.type !== 'ping' && !this.closedByClient) {
        this.pendingMessages = this.pendingMessages.slice(-9);
        this.pendingMessages.push(serialized);
      }
      return false;
    }
    this.ws.send(serialized);
    return true;
  }

  close(): void {
    this.closedByClient = true;
    this.pendingMessages = [];
    this.stopPing();
    if (this.reconnectTimer) {
      clearTimeout(this.reconnectTimer);
      this.reconnectTimer = null;
    }
    if (this.ws) {
      this.ws.close();
      this.ws = null;
    }
  }
}
