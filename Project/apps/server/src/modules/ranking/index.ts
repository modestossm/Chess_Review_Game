import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { ServerDb } from '../../shared/db.js';
import type { EventBus } from '../../shared/events.js';
import { registerRankingRoutes } from './routes.js';
import {
  RankingService,
  type IdentityNamesGateway,
  type MatchRatingChange,
  type RankingPublicApi,
  type RatingHistoryEntry,
  type RatingSnapshot,
} from './service.js';

export type { RankedCategory } from './elo.js';
export type {
  IdentityNamesGateway,
  MatchRatingChange,
  RankingPublicApi,
  RatingHistoryEntry,
  RatingSnapshot,
};

export interface RankingModule {
  publicApi: RankingPublicApi;
  registerRoutes: (app: FastifyInstance, authenticate: preHandlerHookHandler) => void;
}

export function createRankingModule(deps: {
  db: ServerDb;
  eventBus: EventBus;
  identityGateway: IdentityNamesGateway;
}): RankingModule {
  const service = new RankingService(deps.db, deps.eventBus, deps.identityGateway);
  return {
    publicApi: service,
    registerRoutes(app, authenticate) {
      registerRankingRoutes(app, service, authenticate);
    },
  };
}
