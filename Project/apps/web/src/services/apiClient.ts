import type { BasicGameReview } from '@chess/review-core';
import type { SharedHolisticAiReport } from './aiCoach';

export interface ApiUser {
  id: string;
  email: string;
  displayName: string;
  emailVerifiedAt: string | null;
  createdAt: string;
}

export interface ApiGame {
  id: string;
  userId: string;
  clientId: string | null;
  white: string;
  black: string;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  pgn: string;
  startingFen: string;
  finalFen: string;
  mode: string;
  source: string;
  humanColor: 'w' | 'b' | null;
  botElo: number | null;
  reviewStatus: 'pending' | 'completed';
  playedAt: string;
  createdAt: string;
}

export interface ApiGameStats {
  totalGames: number;
  reviewedGames: number;
  wins: number;
  losses: number;
  draws: number;
  byMode: Record<string, number>;
}

export interface ApiStoredReview {
  id: string;
  gameId: string;
  shareId: string | null;
  isPublic: boolean;
  accuracyWhite: number | null;
  accuracyBlack: number | null;
  data: BasicGameReview;
  sharedAiReport?: SharedHolisticAiReport | null;
  createdAt: string;
  updatedAt: string;
}

export interface ApiSharedReviewResponse {
  game: {
    id: string;
    white: string;
    black: string;
    result: '1-0' | '0-1' | '1/2-1/2' | '*';
    pgn: string;
    startingFen: string;
    finalFen: string;
    mode: string;
    source: string;
    humanColor: 'w' | 'b' | null;
    botElo: number | null;
    playedAt: string;
  };
  review: ApiStoredReview;
}

export interface CreateRemoteGameInput {
  clientId?: string;
  white: string;
  black: string;
  result: '1-0' | '0-1' | '1/2-1/2' | '*';
  pgn: string;
  startingFen: string;
  finalFen: string;
  mode: string;
  source?: 'local' | 'lichess' | 'chesscom' | 'online';
  humanColor?: 'w' | 'b' | null;
  botElo?: number | null;
  playedAt?: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

let refreshPromise: Promise<boolean> | null = null;

async function tryRefreshSession(): Promise<boolean> {
  if (refreshPromise) {
    return refreshPromise;
  }
  refreshPromise = (async () => {
    try {
      const response = await fetch('/api/auth/refresh', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      return response.ok;
    } catch {
      return false;
    } finally {
      refreshPromise = null;
    }
  })();
  return refreshPromise;
}

async function requestJson<T>(
  path: string,
  init: RequestInit = {},
  allowRefresh = true,
): Promise<T> {
  const headers = new Headers(init.headers);
  if (init.body !== undefined && !headers.has('Content-Type')) {
    headers.set('Content-Type', 'application/json');
  }

  const response = await fetch(path, {
    ...init,
    credentials: 'include',
    headers,
  });

  if (response.status === 401 && allowRefresh && !path.startsWith('/api/auth/')) {
    const refreshed = await tryRefreshSession();
    if (refreshed) {
      return requestJson<T>(path, init, false);
    }
  }

  if (!response.ok) {
    let code = 'HTTP_ERROR';
    let message = `Request failed (${response.status})`;
    try {
      const payload = (await response.json()) as {
        error?: { code?: string; message?: string };
      };
      if (payload?.error?.code) code = payload.error.code;
      if (payload?.error?.message) message = payload.error.message;
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(response.status, code, message);
  }

  if (response.status === 204) {
    return undefined as T;
  }

  return (await response.json()) as T;
}

export const apiClient = {
  async register(input: { email: string; password: string; displayName: string }) {
    return requestJson<{ user: ApiUser }>('/api/auth/register', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async login(input: { email: string; password: string }) {
    return requestJson<{ user: ApiUser }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async logout() {
    return requestJson<{ ok: boolean }>('/api/auth/logout', {
      method: 'POST',
      body: '{}',
    });
  },

  async verifyEmail(token: string) {
    return requestJson<{ user: ApiUser }>('/api/auth/verify-email', {
      method: 'POST',
      body: JSON.stringify({ token }),
    });
  },

  async resendVerification() {
    return requestJson<{ ok: boolean }>('/api/auth/resend-verification', {
      method: 'POST',
      body: '{}',
    });
  },

  async forgotPassword(email: string) {
    return requestJson<{ ok: boolean }>('/api/auth/forgot-password', {
      method: 'POST',
      body: JSON.stringify({ email }),
    });
  },

  async resetPassword(token: string, newPassword: string) {
    return requestJson<{ ok: boolean }>('/api/auth/reset-password', {
      method: 'POST',
      body: JSON.stringify({ token, newPassword }),
    });
  },

  async getMe() {
    return requestJson<{ user: ApiUser }>('/api/me');
  },

  async updateMe(displayName: string) {
    return requestJson<{ user: ApiUser }>('/api/me', {
      method: 'PATCH',
      body: JSON.stringify({ displayName }),
    });
  },

  async createGame(input: CreateRemoteGameInput) {
    return requestJson<{ game: ApiGame }>('/api/games', {
      method: 'POST',
      body: JSON.stringify(input),
    });
  },

  async importGamesBatch(games: CreateRemoteGameInput[]) {
    return requestJson<{ imported: number; skipped: number; games: ApiGame[] }>(
      '/api/games/import-batch',
      {
        method: 'POST',
        body: JSON.stringify({ games }),
      },
    );
  },

  async listGames(limit = 50, offset = 0) {
    return requestJson<{ games: ApiGame[]; total: number }>(
      `/api/games?limit=${limit}&offset=${offset}`,
    );
  },

  async deleteGame(id: string) {
    return requestJson<void>(`/api/games/${encodeURIComponent(id)}`, {
      method: 'DELETE',
    });
  },

  async getStats() {
    return requestJson<{ stats: ApiGameStats }>('/api/stats');
  },

  async saveReview(gameId: string, review: BasicGameReview) {
    return requestJson<{ review: ApiStoredReview }>(
      `/api/games/${encodeURIComponent(gameId)}/review`,
      {
        method: 'PUT',
        body: JSON.stringify(review),
      },
    );
  },

  async getReview(gameId: string) {
    return requestJson<{ review: ApiStoredReview }>(
      `/api/games/${encodeURIComponent(gameId)}/review`,
    );
  },

  async setReviewShare(
    gameId: string,
    isPublic: boolean,
    aiReport?: SharedHolisticAiReport | null,
  ) {
    const body: { isPublic: boolean; aiReport?: SharedHolisticAiReport | null } = { isPublic };
    if (aiReport !== undefined) {
      body.aiReport = aiReport;
    }
    return requestJson<{ shareId: string | null; isPublic: boolean; hasSharedAiReport?: boolean }>(
      `/api/games/${encodeURIComponent(gameId)}/review/share`,
      {
        method: 'POST',
        body: JSON.stringify(body),
      },
    );
  },

  async getSharedReview(shareId: string) {
    return requestJson<ApiSharedReviewResponse>(
      `/api/reviews/shared/${encodeURIComponent(shareId)}`,
      {},
      false,
    );
  },
};
