import type { FastifyInstance } from 'fastify';
import type { ServerConfig } from '../../shared/config.js';
import { AppError } from '../../shared/errors.js';
import {
  ALLOWED_PROXY_PROVIDERS,
  proxyExplainBodySchema,
  proxyModelsBodySchema,
  type AiProxyService,
} from './proxyService.js';

export function registerAiRoutes(
  app: FastifyInstance,
  proxyService: AiProxyService,
  config: ServerConfig,
  options?: { disableRateLimit?: boolean },
): void {
  const proxyRateLimit = options?.disableRateLimit
    ? undefined
    : {
        rateLimit: {
          max: 30,
          timeWindow: '1 minute',
        },
      };

  app.get('/api/ai/capabilities', async (_request, reply) => {
    const clientId = config.OPENAI_OAUTH_CLIENT_ID ?? null;
    return reply.status(200).send({
      proxyEnabled: config.AI_PROXY_ENABLED,
      allowedProxyProviders: ALLOWED_PROXY_PROVIDERS,
      openaiOAuth: {
        enabled: Boolean(clientId),
        clientId,
        authorizeUrl: config.OPENAI_OAUTH_AUTHORIZE_URL,
        tokenUrl: config.OPENAI_OAUTH_TOKEN_URL,
        scopes: config.OPENAI_OAUTH_SCOPES,
      },
    });
  });

  app.post('/api/ai/proxy/explain', { config: proxyRateLimit }, async (request, reply) => {
    if (!config.AI_PROXY_ENABLED) {
      throw new AppError(503, 'AI_PROXY_DISABLED', 'Stateless AI proxy is disabled on this server');
    }

    const rawHeader = request.headers['x-provider-api-key'];
    const apiKey = typeof rawHeader === 'string' ? rawHeader : '';
    const body = proxyExplainBodySchema.parse(request.body);
    const result = await proxyService.forwardExplain(body, apiKey);
    return reply.status(200).send({
      ...result,
      generatedByAi: true,
    });
  });

  app.post('/api/ai/proxy/models', { config: proxyRateLimit }, async (request, reply) => {
    if (!config.AI_PROXY_ENABLED) {
      throw new AppError(503, 'AI_PROXY_DISABLED', 'Stateless AI proxy is disabled on this server');
    }

    const rawHeader = request.headers['x-provider-api-key'];
    const apiKey = typeof rawHeader === 'string' ? rawHeader : '';
    const body = proxyModelsBodySchema.parse(request.body);
    const models = await proxyService.forwardListModels(body, apiKey);
    return reply.status(200).send({ models, provider: body.provider });
  });
}
