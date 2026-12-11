import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import websocket from '@fastify/websocket';
import Fastify, { type FastifyInstance } from 'fastify';
import { createAiModule } from './modules/ai/index.js';
import { createBillingModule } from './modules/billing/index.js';
import { createGamesModule } from './modules/games/index.js';
import { createIdentityModule } from './modules/identity/index.js';
import { createRankingModule } from './modules/ranking/index.js';
import { createRealtimeModule, type RealtimeTimingConfig } from './modules/realtime/index.js';
import { createReviewModule } from './modules/review/index.js';
import { createAuthPreHandler } from './shared/auth.js';
import type { ServerConfig } from './shared/config.js';
import type { ServerDb } from './shared/db.js';
import type { EmailSender } from './shared/email/index.js';
import { registerErrorHandler } from './shared/errors.js';
import { EventBus } from './shared/events.js';

export interface BuildAppOptions {
  config: ServerConfig;
  db: ServerDb;
  pingDb: () => Promise<boolean>;
  emailSender: EmailSender;
  disableRateLimit?: boolean;
  disableLogging?: boolean;
  realtimeTimings?: Partial<RealtimeTimingConfig>;
  aiFetch?: typeof fetch;
  loggerStream?: NodeJS.WritableStream;
}

const LOGGER_REDACT_PATHS = [
  'req.headers.authorization',
  'req.headers.cookie',
  'req.headers["x-api-key"]',
  'req.headers["x-provider-api-key"]',
  'req.headers["x-goog-api-key"]',
  '*.apiKey',
  '*.api_key',
];

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { config, db, pingDb, emailSender } = options;

  const app = Fastify({
    logger: options.disableLogging
      ? false
      : {
          level: config.NODE_ENV === 'production' ? 'info' : 'debug',
          redact: {
            paths: LOGGER_REDACT_PATHS,
            censor: '[REDACTED]',
          },
          ...(options.loggerStream ? { stream: options.loggerStream } : {}),
        },
    trustProxy: true,
    bodyLimit: 5 * 1024 * 1024, // 5MB max to accommodate full game review JSON payloads
  });

  await app.register(cookie);
  await app.register(cors, {
    origin: config.APP_ORIGIN,
    credentials: true,
  });
  await app.register(websocket);

  if (!options.disableRateLimit) {
    await app.register(rateLimit, {
      global: true,
      max: 200,
      timeWindow: '1 minute',
    });
  }

  registerErrorHandler(app);

  const eventBus = new EventBus();
  const identityModule = createIdentityModule({
    db,
    config,
    emailSender,
    eventBus,
  });
  const gamesModule = createGamesModule({ db, eventBus });
  const reviewModule = createReviewModule({
    db,
    gamesGateway: gamesModule.publicApi,
    eventBus,
  });
  const rankingModule = createRankingModule({
    db,
    eventBus,
    identityGateway: identityModule.publicApi,
  });
  const realtimeModule = createRealtimeModule({
    db,
    config,
    eventBus,
    gamesGateway: gamesModule.publicApi,
    rankingGateway: rankingModule.publicApi,
    verifyUserToken: (token) => identityModule.publicApi.verifyAccessToken(token),
    getUserDisplayName: async (userId) => {
      const profile = await identityModule.publicApi.getProfile(userId);
      return profile.displayName;
    },
    timings: options.realtimeTimings,
  });

  const aiModule = createAiModule({
    config,
    fetchImpl: options.aiFetch,
  });
  // Structured stage 5.2 billing placeholder
  createBillingModule();

  app.addHook('onClose', async () => {
    realtimeModule.dispose();
  });

  const authenticate = createAuthPreHandler((token) =>
    identityModule.service.verifyAccessToken(token),
  );

  app.get('/health', async (_request, reply) => {
    const dbOk = await pingDb();
    const statusCode = dbOk ? 200 : 503;
    return reply.status(statusCode).send({
      status: dbOk ? 'ok' : 'degraded',
      db: dbOk ? 'ok' : 'error',
      timestamp: new Date().toISOString(),
    });
  });

  identityModule.registerRoutes(app, authenticate, {
    disableRateLimit: options.disableRateLimit,
  });
  gamesModule.registerRoutes(app, authenticate);
  reviewModule.registerRoutes(app, authenticate);
  rankingModule.registerRoutes(app, authenticate);
  realtimeModule.registerRoutes(app, {
    disableRateLimit: options.disableRateLimit,
  });
  aiModule.registerRoutes(app, {
    disableRateLimit: options.disableRateLimit,
  });

  return app;
}
