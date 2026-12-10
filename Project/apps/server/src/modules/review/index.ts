import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { ServerDb } from '../../shared/db.js';
import type { EventBus } from '../../shared/events.js';
import { registerReviewRoutes } from './routes.js';
import { ReviewService, type GamesGateway, type ReviewPublicApi } from './service.js';

export type { GamesGateway, ReviewPublicApi, StoredReviewRecord } from './service.js';

export interface ReviewModule {
  publicApi: ReviewPublicApi;
  registerRoutes: (app: FastifyInstance, authenticate: preHandlerHookHandler) => void;
}

export function createReviewModule(deps: {
  db: ServerDb;
  gamesGateway: GamesGateway;
  eventBus: EventBus;
}): ReviewModule {
  const service = new ReviewService(deps.db, deps.gamesGateway, deps.eventBus);
  return {
    publicApi: service,
    registerRoutes(app, authenticate) {
      registerReviewRoutes(app, service, authenticate);
    },
  };
}
