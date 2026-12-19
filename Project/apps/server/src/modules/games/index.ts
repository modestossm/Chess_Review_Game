import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { ServerDb } from '../../shared/db.js';
import type { EventBus } from '../../shared/events.js';
import { registerGamesRoutes } from './routes.js';
import { GamesService, type GamesPublicApi } from './service.js';

export type {
  CreateGameInput,
  CreateOnlineGameInput,
  GameRecord,
  GameStats,
  GamesPublicApi,
  PublicGameSummary,
} from './service.js';

export interface GamesModule {
  publicApi: GamesPublicApi;
  registerRoutes: (app: FastifyInstance, authenticate: preHandlerHookHandler) => void;
  dispose: () => void;
}

export function createGamesModule(deps: { db: ServerDb; eventBus: EventBus }): GamesModule {
  const service = new GamesService(deps.db, deps.eventBus);
  return {
    publicApi: service,
    registerRoutes(app, authenticate) {
      registerGamesRoutes(app, service, authenticate);
    },
    dispose() {
      service.dispose();
    },
  };
}
