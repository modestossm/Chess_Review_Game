import type { FastifyInstance } from 'fastify';
import type { ServerConfig } from '../../shared/config.js';
import { AiProxyService } from './proxyService.js';
import { registerAiRoutes } from './routes.js';

export type { AllowedProxyProvider, ProxyExplainInput, ProxyExplainResult } from './proxyService.js';

export interface AiModule {
  readonly stage: 5;
  registerRoutes: (app: FastifyInstance, options?: { disableRateLimit?: boolean }) => void;
}

export function createAiModule(deps: {
  config: ServerConfig;
  fetchImpl?: typeof fetch;
}): AiModule {
  const proxyService = new AiProxyService(deps.fetchImpl, deps.config.APP_ORIGIN);
  return {
    stage: 5,
    registerRoutes(app, options) {
      registerAiRoutes(app, proxyService, deps.config, options);
    },
  };
}
