import {
  ALLOWED_PROXY_PROVIDERS,
  AiUpstreamError,
  REASONING_EFFORTS,
  executeProviderExplain,
  executeProviderListModels,
  proxyExplainBodySchema,
  proxyModelsBodySchema,
  type AllowedProxyProvider,
  type ProxyExplainInput,
  type ProxyExplainResult,
  type ProxyModelsInput,
  type ReasoningEffort,
} from '@chess/contracts';
import { AppError, BadRequestError } from '../../shared/errors.js';

export {
  ALLOWED_PROXY_PROVIDERS,
  REASONING_EFFORTS,
  proxyExplainBodySchema,
  proxyModelsBodySchema,
  type AllowedProxyProvider,
  type ProxyExplainInput,
  type ProxyExplainResult,
  type ProxyModelsInput,
  type ReasoningEffort,
};

/**
 * Stateless BYOK forwarding service: never stores, caches, or logs the caller's API key.
 * Delegates all provider payload & model-filtering logic to `@chess/contracts`.
 */
export class AiProxyService {
  constructor(
    private readonly fetchImpl: typeof fetch = globalThis.fetch,
    private readonly appOrigin: string = 'http://localhost:5173',
  ) {}

  async forwardExplain(input: ProxyExplainInput, rawApiKey: string): Promise<ProxyExplainResult> {
    const apiKey = rawApiKey.trim();
    if (!apiKey) {
      throw new BadRequestError('Missing x-provider-api-key header', 'MISSING_PROVIDER_KEY');
    }

    try {
      const text = await executeProviderExplain({
        provider: input.provider,
        apiKey,
        model: input.model,
        system: input.system,
        user: input.user,
        temperature: input.temperature,
        maxTokens: input.maxTokens,
        reasoningEffort: input.reasoningEffort,
        responseFormat: input.responseFormat,
        referer: this.appOrigin,
        geminiAuthMode: 'header',
        timeoutMs: 90_000,
        fetchImpl: this.fetchImpl,
      });
      return { text, model: input.model, provider: input.provider };
    } catch (err) {
      if (err instanceof AiUpstreamError) {
        throw new AppError(502, 'AI_UPSTREAM_ERROR', err.message);
      }
      throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Failed to reach upstream AI provider');
    }
  }

  async forwardListModels(input: ProxyModelsInput, rawApiKey: string): Promise<string[]> {
    const apiKey = rawApiKey.trim();
    if (!apiKey) {
      throw new BadRequestError('Missing x-provider-api-key header', 'MISSING_PROVIDER_KEY');
    }

    try {
      return await executeProviderListModels({
        provider: input.provider,
        apiKey,
        referer: this.appOrigin,
        geminiAuthMode: 'header',
        timeoutMs: 15_000,
        fetchImpl: this.fetchImpl,
      });
    } catch (err) {
      if (err instanceof AiUpstreamError) {
        throw new AppError(502, 'AI_UPSTREAM_ERROR', err.message);
      }
      throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Failed to reach upstream AI provider');
    }
  }
}
