import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import type { ServerConfig } from '../../shared/config.js';
import type { ServerDb } from '../../shared/db.js';
import type { EmailSender } from '../../shared/email/index.js';
import type { EventBus } from '../../shared/events.js';
import { registerIdentityRoutes } from './routes.js';
import { IdentityService } from './service.js';

export type { AuthSessionResult, PublicUser } from './service.js';

export interface IdentityModule {
  service: IdentityService;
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
    registerRoutes(app, authenticate, options) {
      registerIdentityRoutes(app, service, deps.config, authenticate, options);
    },
  };
}
