import type { PieceType, Square } from '@chess/chess-core';
import type {
  GuestSessionDto,
  LeaderboardEntryDto,
  MatchSeatInfoDto,
  MatchStateSnapshotDto,
  MatchStatus,
  RankedCategory,
  RankedTimeControlKey,
  RatingHistoryEntryDto,
  ServerWsMessage,
  TimeControlCategory,
  TimeControlKey,
  UserRankingsResponseDto,
} from '@chess/contracts';
import { requestJson } from './apiClient';
import {
  readJsonStorage,
  readStorage,
  removeStorage,
  writeJsonStorage,
  writeStorage,
} from './clientStorage';

export type {
  MatchStatus,
  ServerWsMessage,
  TimeControlCategory,
  TimeControlKey,
};
export type OnlineMatchSeat = MatchSeatInfoDto;
export type OnlineMatchState = MatchStateSnapshotDto;
export type GuestSession = GuestSessionDto;
export type RatingHistoryItem = RatingHistoryEntryDto;
export type UserRankingsResponse = UserRankingsResponseDto;
export type LeaderboardEntry = LeaderboardEntryDto;

const GUEST_SESSION_KEY = 'chess-review-guest-session';
const ACTIVE_ONLINE_ROOM_KEY = 'chess-review-active-online-room';

export function saveActiveOnlineRoomCode(roomCode: string | null): void {
  if (!roomCode) {
    removeStorage(ACTIVE_ONLINE_ROOM_KEY, 'session');
  } else {
    writeStorage(ACTIVE_ONLINE_ROOM_KEY, roomCode.trim().toUpperCase(), 'session');
  }
}

export function loadActiveOnlineRoomCode(): string | null {
  const code = readStorage(ACTIVE_ONLINE_ROOM_KEY, 'session');
  return code ? code.trim().toUpperCase() : null;
}

export function loadSavedGuestSession(): GuestSession | null {
  const parsed = readJsonStorage<GuestSession>(GUEST_SESSION_KEY, 'local');
  return parsed?.token && parsed?.guestId ? parsed : null;
}

export function saveGuestSession(session: GuestSession): void {
  writeJsonStorage(GUEST_SESSION_KEY, session, 'local');
}

export async function ensureGuestSession(displayName?: string): Promise<GuestSession> {
  const existing = loadSavedGuestSession();
  if (existing) {
    return existing;
  }
  const session = await requestJson<GuestSession>(
    '/api/realtime/guest-token',
    {
      method: 'POST',
      body: JSON.stringify(displayName?.trim() ? { displayName: displayName.trim() } : {}),
    },
    false,
  );
  saveGuestSession(session);
  return session;
}

export async function createPrivateRoomApi(
  timeControlKey: TimeControlKey,
  guestToken?: string,
): Promise<OnlineMatchState> {
  const payload = await requestJson<{ match: OnlineMatchState }>('/api/realtime/rooms', {
    method: 'POST',
    headers: guestToken ? { 'x-guest-token': guestToken } : undefined,
    body: JSON.stringify({ timeControlKey }),
  });
  return payload.match;
}

export async function joinPrivateRoomApi(
  roomCode: string,
  guestToken?: string,
): Promise<OnlineMatchState> {
  const payload = await requestJson<{ match: OnlineMatchState }>(
    `/api/realtime/rooms/${encodeURIComponent(roomCode)}/join`,
    {
      method: 'POST',
      headers: guestToken ? { 'x-guest-token': guestToken } : undefined,
      body: '{}',
    },
  );
  return payload.match;
}

export async function listMyRoomsApi(guestToken?: string): Promise<OnlineMatchState[]> {
  try {
    const payload = await requestJson<{ rooms?: OnlineMatchState[] }>('/api/realtime/rooms/mine', {
      method: 'GET',
      headers: guestToken ? { 'x-guest-token': guestToken } : undefined,
    });
    return payload.rooms ?? [];
  } catch {
    return [];
  }
}

export async function cancelPrivateRoomApi(
  roomCode: string,
  guestToken?: string,
): Promise<void> {
  await requestJson<{ ok: boolean }>(`/api/realtime/rooms/${encodeURIComponent(roomCode)}`, {
    method: 'DELETE',
    headers: guestToken ? { 'x-guest-token': guestToken } : undefined,
  });
}

export async function getMyRankingsApi(): Promise<UserRankingsResponse> {
  return requestJson<UserRankingsResponse>('/api/ranking/me');
}

export async function getLeaderboardApi(
  category: RankedCategory,
  limit = 10,
): Promise<{ category: RankedCategory; entries: LeaderboardEntry[] }> {
  return requestJson<{ category: RankedCategory; entries: LeaderboardEntry[] }>(
    `/api/ranking/leaderboard?category=${encodeURIComponent(category)}&limit=${limit}`,
  );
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
    if (
      this.ws &&
      (this.ws.readyState === WebSocket.OPEN || this.ws.readyState === WebSocket.CONNECTING)
    ) {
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
      | { type: 'queue:join'; timeControlKey: RankedTimeControlKey }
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
