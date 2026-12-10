import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { ServerConfig } from '../../shared/config.js';
import type { ServerDb } from '../../shared/db.js';
import type { EmailSender } from '../../shared/email/index.js';
import type { EventBus } from '../../shared/events.js';
import { registerIdentityRoutes } from './routes.js';
import { IdentityService, type PublicUser } from './service.js';

export type { AuthSessionResult, PublicUser } from './service.js';

export interface IdentityPublicApi {
  verifyAccessToken: (token: string) => Promise<{ id: string; email: string }>;
  getProfile: (userId: string) => Promise<PublicUser>;
  getDisplayNamesByIds: (userIds: string[]) => Promise<Map<string, string>>;
}

export interface IdentityModule {
  service: IdentityService;
  publicApi: IdentityPublicApi;
  registerRoutes: (
    app: FastifyInstance,
    authenticate: preHandlerHookHandler,
    options?: { disableRateLimit?: boolean },
  ) => void;
}

export function createIdentityModule(deps: {
  db: ServerDb;
  config: ServerConfig;
  emailSender: EmailSender;
  eventBus: EventBus;
}): IdentityModule {
  const service = new IdentityService(deps.db, deps.config, deps.emailSender, deps.eventBus);
  return {
    service,
    publicApi: service,
    registerRoutes(app, authenticate, options) {
      registerIdentityRoutes(app, service, deps.config, authenticate, options);
    },
  };
}
