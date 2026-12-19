import {
  AiUpstreamError,
  executeProviderExplain,
  executeProviderListModels,
} from '@chess/contracts';
import { requestJson } from '../apiClient';
import { CURATED_MODELS, DEFAULT_BASE_URLS, DEFAULT_MODELS, isAiConfigured } from './config';
import type {
  AiCapabilities,
  AiCoachConfig,
  AiExplanationResult,
  AiProvider,
  ReasoningEffort,
} from './types';

function getBrowserReferer(): string {
  return typeof window !== 'undefined' && window.location?.origin
    ? window.location.origin
    : 'https://chess-review.local';
}

export async function fetchAiCapabilities(): Promise<AiCapabilities> {
  const fallback: AiCapabilities = {
    proxyEnabled: false,
    allowedProxyProviders: ['openai', 'gemini', 'anthropic', 'groq', 'openrouter'],
    openaiOAuth: {
      enabled: false,
      clientId: null,
      authorizeUrl: 'https://auth.openai.com/oauth/authorize',
      tokenUrl: 'https://auth.openai.com/oauth/token',
      scopes: 'openid profile model.request',
    },
  };
  try {
    return await requestJson<AiCapabilities>('/api/ai/capabilities', {}, false);
  } catch {
    return fallback;
  }
}

export async function fetchProviderModels(
  params: {
    provider: AiProvider;
    apiKey: string;
    baseUrl?: string;
    useCorsProxy?: boolean;
  },
  signal?: AbortSignal,
): Promise<string[]> {
  const { provider, apiKey, useCorsProxy } = params;
  if (provider === 'none') {
    return [];
  }
  const key = apiKey.trim();
  const baseUrl = (params.baseUrl?.trim() || DEFAULT_BASE_URLS[provider]).replace(/\/+$/, '');

  if (provider !== 'custom' && !key) {
    return CURATED_MODELS[provider];
  }

  if (useCorsProxy && provider !== 'custom') {
    const proxyProvider = provider === 'openai_oauth' ? 'openai' : provider;
    const data = await requestJson<{ models?: string[] }>(
      '/api/ai/proxy/models',
      {
        method: 'POST',
        signal,
        headers: {
          'Content-Type': 'application/json',
          'x-provider-api-key': key,
        },
        body: JSON.stringify({ provider: proxyProvider }),
      },
      false,
    );
    const list = (data.models ?? []).filter(Boolean);
    return list.length > 0 ? list : CURATED_MODELS[provider];
  }

  const list = await executeProviderListModels({
    provider,
    apiKey: key,
    baseUrl,
    referer: getBrowserReferer(),
    geminiAuthMode: 'header',
    anthropicBrowserAccess: true,
    signal,
  });
  return list.length > 0 ? list : CURATED_MODELS[provider];
}

async function callViaStatelessProxy(params: {
  provider: AiProvider;
  apiKey: string;
  model: string;
  system: string;
  user: string;
  engineEval: string;
  reasoningEffort: ReasoningEffort;
  maxTokens?: number;
  responseFormat?: 'text' | 'json';
  temperature?: number;
  signal?: AbortSignal;
}): Promise<AiExplanationResult> {
  const proxyProvider = params.provider === 'openai_oauth' ? 'openai' : params.provider;
  const data = await requestJson<{ text?: string }>(
    '/api/ai/proxy/explain',
    {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-provider-api-key': params.apiKey.trim(),
      },
      signal: params.signal,
      body: JSON.stringify({
        provider: proxyProvider,
        model: params.model,
        system: params.system,
        user: params.user,
        temperature: params.temperature ?? 0.3,
        maxTokens: params.maxTokens ?? 350,
        reasoningEffort: params.reasoningEffort,
        responseFormat: params.responseFormat ?? 'text',
      }),
    },
    false,
  );
  const text = data.text?.trim();
  if (!text) {
    throw new Error('Empty AI proxy response');
  }
  return {
    text,
    model: params.model,
    provider: params.provider,
    engineEval: params.engineEval,
    generatedByAi: true,
  };
}

export interface CallAiProviderParams {
  system: string;
  user: string;
  engineEval: string;
  maxTokens?: number;
  temperature?: number;
  responseFormat?: 'text' | 'json';
  signal?: AbortSignal;
}

export async function callAiProvider(
  params: CallAiProviderParams,
  config: AiCoachConfig,
): Promise<AiExplanationResult> {
  if (!isAiConfigured(config) || config.provider === 'none') {
    throw new Error('AI provider not configured');
  }

  const provider = config.provider;
  const model = config.model.trim() || DEFAULT_MODELS[provider];
  const baseUrl = (config.baseUrl.trim() || DEFAULT_BASE_URLS[provider]).replace(/\/+$/, '');
  const effort: ReasoningEffort = config.reasoningEffort ?? 'auto';
  const maxTokens = params.maxTokens ?? 350;
  const temperature = params.temperature ?? 0.3;
  const responseFormat = params.responseFormat ?? 'text';
  const { system, user, engineEval } = params;

  const timeoutController = new AbortController();
  let timedOut = false;
  const timeoutId = setTimeout(() => {
    timedOut = true;
    timeoutController.abort();
  }, 90_000);
  const onCallerAbort = () => timeoutController.abort();
  if (params.signal) {
    if (params.signal.aborted) {
      clearTimeout(timeoutId);
      throw new DOMException('Aborted', 'AbortError');
    }
    params.signal.addEventListener('abort', onCallerAbort, { once: true });
  }
  const signal = timeoutController.signal;

  const proxyCall = () =>
    callViaStatelessProxy({
      provider,
      apiKey: config.apiKey,
      model,
      system,
      user,
      engineEval,
      reasoningEffort: effort,
      maxTokens,
      temperature,
      responseFormat,
      signal,
    });

  try {
    if (config.useCorsProxy && provider !== 'custom') {
      return await proxyCall();
    }

    try {
      const text = await executeProviderExplain({
        provider,
        apiKey: config.apiKey,
        model,
        baseUrl,
        system,
        user,
        temperature,
        maxTokens,
        reasoningEffort: effort,
        responseFormat,
        referer: getBrowserReferer(),
        geminiAuthMode: 'query',
        anthropicBrowserAccess: true,
        signal,
        timeoutMs: 90_000,
      });
      return { text, model, provider, engineEval, generatedByAi: true };
    } catch (err) {
      if (timedOut) {
        throw new Error('AI request timed out (90s)');
      }
      if (params.signal?.aborted) {
        throw new DOMException('Aborted', 'AbortError');
      }
      if (
        err instanceof AiUpstreamError &&
        err.kind === 'network' &&
        provider !== 'custom' &&
        config.apiKey.trim()
      ) {
        return await proxyCall();
      }
      throw err;
    }
  } finally {
    clearTimeout(timeoutId);
    params.signal?.removeEventListener('abort', onCallerAbort);
  }
}
