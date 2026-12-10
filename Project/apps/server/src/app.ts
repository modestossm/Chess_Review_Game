import cookie from '@fastify/cookie';
import cors from '@fastify/cors';
import rateLimit from '@fastify/rate-limit';
import Fastify, { type FastifyInstance } from 'fastify';
import { createAiModule } from './modules/ai/index.js';
import { createBillingModule } from './modules/billing/index.js';
import { createGamesModule } from './modules/games/index.js';
import { createIdentityModule } from './modules/identity/index.js';
import { createRankingModule } from './modules/ranking/index.js';
import { createRealtimeModule } from './modules/realtime/index.js';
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
}

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const { config, db, pingDb, emailSender } = options;

  const app = Fastify({
    logger: options.disableLogging
      ? false
      : {
          level: config.NODE_ENV === 'production' ? 'info' : 'debug',
        },
    trustProxy: true,
    bodyLimit: 5 * 1024 * 1024, // 5MB max to accommodate full game review JSON payloads
  });

  await app.register(cookie);
  await app.register(cors, {
    origin: config.APP_ORIGIN,
    credentials: true,
  });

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

  // Structured stage 4/5 placeholders
  createRealtimeModule();
  createRankingModule();
  createAiModule();
  createBillingModule();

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

  return app;
}
