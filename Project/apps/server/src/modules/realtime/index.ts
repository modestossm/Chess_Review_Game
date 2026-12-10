import type { FastifyInstance } from 'fastify';
import type { AuthUser } from '../../shared/auth.js';
import type { ServerConfig } from '../../shared/config.js';
import type { ServerDb } from '../../shared/db.js';
import type { EventBus } from '../../shared/events.js';
import { GuestAuthService } from './guestAuth.js';
import {
  RealtimeRoomManager,
  type GamesRealtimeGateway,
  type RankingRealtimeGateway,
  type RealtimeTimingConfig,
} from './roomManager.js';
import { registerRealtimeRoutes } from './routes.js';

export type {
  GamesRealtimeGateway,
  MatchRatingChangeView,
  MatchStateSnapshot,
  MatchStatus,
  RankingRealtimeGateway,
  RealtimeTimingConfig,
} from './roomManager.js';
export type { TimeControlCategory, TimeControlKey, TimeControlSpec } from './timeControls.js';

export interface RealtimeModule {
  roomManager: RealtimeRoomManager;
  registerRoutes: (
    app: FastifyInstance,
    options?: { disableRateLimit?: boolean },
  ) => void;
  dispose: () => void;
}

export function createRealtimeModule(deps: {
  db: ServerDb;
  config: ServerConfig;
  eventBus: EventBus;
  gamesGateway: GamesRealtimeGateway;
  rankingGateway: RankingRealtimeGateway;
  verifyUserToken: (token: string) => Promise<AuthUser>;
  getUserDisplayName: (userId: string) => Promise<string>;
  timings?: Partial<RealtimeTimingConfig>;
}): RealtimeModule {
  const guestAuth = new GuestAuthService(deps.config);
  const roomManager = new RealtimeRoomManager(
    deps.db,
    deps.eventBus,
    deps.gamesGateway,
    deps.rankingGateway,
    deps.timings,
  );

  return {
    roomManager,
    registerRoutes(app, options) {
      registerRealtimeRoutes(app, {
        roomManager,
        guestAuth,
        verifyUserToken: deps.verifyUserToken,
        getUserDisplayName: deps.getUserDisplayName,
        disableRateLimit: options?.disableRateLimit,
      });
    },
    dispose() {
      roomManager.dispose();
    },
  };
}
