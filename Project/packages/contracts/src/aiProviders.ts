import { z } from 'zod';

export const ALLOWED_PROXY_PROVIDERS = [
  'openai',
  'gemini',
  'anthropic',
  'groq',
  'openrouter',
] as const;

export type AllowedProxyProvider = (typeof ALLOWED_PROXY_PROVIDERS)[number];

export type AiProvider = 'none' | AllowedProxyProvider | 'openai_oauth' | 'custom';

export const REASONING_EFFORTS = ['auto', 'low', 'medium', 'high'] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

export type CoachTone = 'didactic' | 'casual';

export interface AiCapabilities {
  proxyEnabled: boolean;
  allowedProxyProviders: readonly AllowedProxyProvider[];
  openaiOAuth: {
    enabled: boolean;
    authorizeUrl: string | null;
    tokenUrl: string | null;
    clientId: string | null;
    scopes: string;
  };
}

export const proxyExplainBodySchema = z.object({
  provider: z.enum(ALLOWED_PROXY_PROVIDERS),
  model: z
    .string()
    .trim()
    .min(1)
    .max(120)
    .regex(/^[a-zA-Z0-9._:/-]+$/, 'Invalid model identifier'),
  system: z.string().min(1).max(8000),
  user: z.string().min(1).max(45000),
  temperature: z.number().min(0).max(1).default(0.3),
  maxTokens: z.number().int().min(32).max(8192).default(350),
  reasoningEffort: z.enum(REASONING_EFFORTS).default('auto'),
  responseFormat: z.enum(['text', 'json']).default('text'),
});

export type ProxyExplainInput = z.infer<typeof proxyExplainBodySchema>;

export const proxyModelsBodySchema = z.object({
  provider: z.enum(ALLOWED_PROXY_PROVIDERS),
});

export type ProxyModelsInput = z.infer<typeof proxyModelsBodySchema>;

export interface ProxyExplainResult {
  text: string;
  model: string;
  provider: AllowedProxyProvider;
}

export const DEFAULT_AI_MODELS: Readonly<Record<AiProvider, string>> = {
  none: '',
  openai: 'gpt-4o-mini',
  gemini: 'gemini-2.5-flash',
  anthropic: 'claude-3-5-haiku-latest',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'openai/gpt-4o-mini',
  openai_oauth: 'gpt-4o-mini',
  custom: 'gpt-4o-mini',
};

export const CURATED_AI_MODELS: Readonly<Record<AiProvider, readonly string[]>> = {
  none: [],
  openai: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4.1', 'gpt-4o', 'o4-mini', 'o3-mini'],
  gemini: [
    'gemini-2.5-flash',
    'gemini-2.5-pro',
    'gemini-2.5-flash-lite',
    'gemini-2.0-flash',
    'gemini-1.5-flash',
  ],
  anthropic: [
    'claude-3-5-haiku-latest',
    'claude-sonnet-4-20250514',
    'claude-3-7-sonnet-latest',
    'claude-3-5-sonnet-latest',
  ],
  groq: [
    'llama-3.3-70b-versatile',
    'llama-3.1-8b-instant',
    'qwen-qwq-32b',
    'deepseek-r1-distill-llama-70b',
  ],
  openrouter: [
    'openai/gpt-4o-mini',
    'google/gemini-2.5-flash',
    'anthropic/claude-3.5-haiku',
    'meta-llama/llama-3.3-70b-instruct',
    'deepseek/deepseek-r1',
  ],
  openai_oauth: ['gpt-4o-mini', 'gpt-4.1-mini', 'gpt-4.1', 'gpt-4o', 'o4-mini'],
  custom: ['gpt-4o-mini', 'llama3.2', 'qwen2.5'],
};

export const DEFAULT_AI_BASE_URLS: Readonly<Record<AiProvider, string>> = {
  none: '',
  openai: 'https://api.openai.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  anthropic: 'https://api.anthropic.com/v1',
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  openai_oauth: 'https://api.openai.com/v1',
  custom: 'http://localhost:11434/v1',
};

export function isOpenAiReasoningModel(model: string): boolean {
  return /^(o1|o3|o4|gpt-5)/i.test(model);
}

export function isGemini25ThinkingModel(model: string): boolean {
  return /gemini-2\.5|thinking/i.test(model);
}

export function isGeminiNextGenThinkingModel(model: string): boolean {
  return /gemini-([3-9]|[1-9]\d)|neon|hydrogen/i.test(model);
}

export function isAnthropicThinkingModel(model: string): boolean {
  return /claude-(3-7|sonnet-4|opus-4|haiku-4|4)/i.test(model);
}

export class AiUpstreamError extends Error {
  constructor(
    message: string,
    public readonly kind: 'network' | 'http' | 'empty' = 'http',
    public readonly upstreamStatus?: number,
  ) {
    super(message);
    this.name = 'AiUpstreamError';
  }
}

export interface ProviderExplainRequest {
  provider: Exclude<AiProvider, 'none'>;
  apiKey: string;
  model: string;
  baseUrl?: string;
  system: string;
  user: string;
  temperature?: number;
  maxTokens?: number;
  reasoningEffort?: ReasoningEffort;
  responseFormat?: 'text' | 'json';
  referer?: string;
  geminiAuthMode?: 'header' | 'query';
  anthropicBrowserAccess?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

export interface ProviderModelsRequest {
  provider: Exclude<AiProvider, 'none'>;
  apiKey: string;
  baseUrl?: string;
  referer?: string;
  geminiAuthMode?: 'header' | 'query';
  anthropicBrowserAccess?: boolean;
  signal?: AbortSignal;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function createRequestSignal(
  externalSignal: AbortSignal | undefined,
  timeoutMs: number,
): { signal: AbortSignal; cleanup: () => void } {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  const onExternalAbort = () => controller.abort();
  if (externalSignal) {
    if (externalSignal.aborted) {
      controller.abort();
    } else {
      externalSignal.addEventListener('abort', onExternalAbort, { once: true });
    }
  }
  return {
    signal: controller.signal,
    cleanup: () => {
      clearTimeout(timer);
      externalSignal?.removeEventListener('abort', onExternalAbort);
    },
  };
}

/**
 * Unified AI completion execution layer shared across server stateless proxy and browser direct calls.
 */
export async function executeProviderExplain(req: ProviderExplainRequest): Promise<string> {
  const apiKey = req.apiKey.trim();
  const model = req.model.trim() || DEFAULT_AI_MODELS[req.provider];
  const baseUrl = (req.baseUrl?.trim() || DEFAULT_AI_BASE_URLS[req.provider]).replace(/\/+$/, '');
  const temperature = req.temperature ?? 0.3;
  const maxTokens = req.maxTokens ?? 350;
  const reasoningEffort = req.reasoningEffort ?? 'auto';
  const responseFormat = req.responseFormat ?? 'text';
  const fetchImpl = req.fetchImpl ?? globalThis.fetch;
  const { signal, cleanup } = createRequestSignal(req.signal, req.timeoutMs ?? 90_000);

  try {
    if (req.provider === 'gemini') {
      const authMode = req.geminiAuthMode ?? 'header';
      const endpoint =
        authMode === 'query'
          ? `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`
          : `${baseUrl}/models/${encodeURIComponent(model)}:generateContent`;
      const headers: Record<string, string> = { 'Content-Type': 'application/json' };
      if (authMode === 'header') {
        headers['x-goog-api-key'] = apiKey;
      }

      const baseGenerationConfig: Record<string, unknown> = {
        temperature,
        maxOutputTokens: Math.min(16384, Math.max(8192, maxTokens * 2)),
      };
      if (responseFormat === 'json') {
        baseGenerationConfig.responseMimeType = 'application/json';
      }

      const generationConfigWithThinking: Record<string, unknown> = { ...baseGenerationConfig };
      let hasThinkingConfig = false;
      if (reasoningEffort !== 'auto') {
        if (isGemini25ThinkingModel(model)) {
          const budgetMap: Record<Exclude<ReasoningEffort, 'auto'>, number> = {
            low: 256,
            medium: 1024,
            high: 2048,
          };
          generationConfigWithThinking.thinkingConfig = {
            thinkingBudget: budgetMap[reasoningEffort],
          };
          hasThinkingConfig = true;
        } else if (isGeminiNextGenThinkingModel(model)) {
          generationConfigWithThinking.thinkingConfig = {
            thinkingLevel: reasoningEffort.toUpperCase(),
          };
          hasThinkingConfig = true;
        }
      }

      const sendGemini = (genConfig: Record<string, unknown>) =>
        fetchImpl(endpoint, {
          method: 'POST',
          headers,
          signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: req.system }] },
            contents: [{ role: 'user', parts: [{ text: req.user }] }],
            generationConfig: genConfig,
          }),
        });

      let response: Response;
      try {
        response = await sendGemini(generationConfigWithThinking);
        if (response.status === 400 && hasThinkingConfig) {
          response = await sendGemini(baseGenerationConfig);
        }
        if (response.status === 400 && responseFormat === 'json') {
          const fallbackConfig = { ...baseGenerationConfig };
          delete fallbackConfig.responseMimeType;
          response = await sendGemini(fallbackConfig);
        }
      } catch {
        throw new AiUpstreamError('Failed to reach upstream AI provider', 'network');
      }

      if (!response.ok) {
        throw new AiUpstreamError(
          `Upstream AI provider returned status ${response.status}`,
          'http',
          response.status,
        );
      }

      const data = (await response.json()) as {
        candidates?: Array<{
          finishReason?: string;
          content?: { parts?: Array<{ text?: string; thought?: boolean }> };
        }>;
      };
      const candidate = data.candidates?.[0];
      const parts = candidate?.content?.parts ?? [];
      const text =
        parts
          .filter((p) => !p.thought && typeof p.text === 'string')
          .map((p) => p.text)
          .join('')
          .trim() || parts.find((p) => typeof p.text === 'string' && p.text.trim())?.text?.trim();
      if (!text) {
        throw new AiUpstreamError(
          `Empty response from upstream AI provider (${candidate?.finishReason ?? 'NO_TEXT'})`,
          'empty',
        );
      }
      return text;
    }

    if (req.provider === 'anthropic') {
      const useThinking = reasoningEffort !== 'auto' && isAnthropicThinkingModel(model);
      const budgetMap: Record<Exclude<ReasoningEffort, 'auto'>, number> = {
        low: 1024,
        medium: 2048,
        high: 4096,
      };
      const anthropicBody: Record<string, unknown> = {
        model,
        max_tokens: useThinking
          ? budgetMap[reasoningEffort as Exclude<ReasoningEffort, 'auto'>] + maxTokens
          : maxTokens,
        system: req.system,
        messages: [{ role: 'user', content: req.user }],
      };
      if (useThinking) {
        anthropicBody.thinking = {
          type: 'enabled',
          budget_tokens: budgetMap[reasoningEffort as Exclude<ReasoningEffort, 'auto'>],
        };
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      };
      if (req.anthropicBrowserAccess) {
        headers['anthropic-dangerous-direct-browser-access'] = 'true';
      }

      let response: Response;
      try {
        response = await fetchImpl(`${baseUrl}/messages`, {
          method: 'POST',
          headers,
          signal,
          body: JSON.stringify(anthropicBody),
        });
      } catch {
        throw new AiUpstreamError('Failed to reach upstream AI provider', 'network');
      }

      if (!response.ok) {
        throw new AiUpstreamError(
          `Upstream AI provider returned status ${response.status}`,
          'http',
          response.status,
        );
      }

      const data = (await response.json()) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      const text = data.content?.find((c) => c.type === 'text')?.text?.trim();
      if (!text) {
        throw new AiUpstreamError('Empty response from upstream AI provider', 'empty');
      }
      return text;
    }

    // OpenAI-compatible (openai, openai_oauth, groq, openrouter, custom)
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    if (req.provider === 'openrouter') {
      headers['HTTP-Referer'] = req.referer ?? 'http://localhost:5173';
      headers['X-Title'] = 'Chess Review Game';
    }

    const reasoningModel = isOpenAiReasoningModel(model);
    const requestPayload: Record<string, unknown> = {
      model,
      messages: [
        { role: 'system', content: req.system },
        { role: 'user', content: req.user },
      ],
    };

    if (reasoningModel) {
      requestPayload.max_completion_tokens = Math.max(maxTokens, 900);
      if (reasoningEffort !== 'auto') {
        requestPayload.reasoning_effort = reasoningEffort;
      }
    } else {
      requestPayload.temperature = temperature;
      requestPayload.max_tokens = maxTokens;
      if (req.provider === 'openrouter' && reasoningEffort !== 'auto') {
        requestPayload.reasoning = { effort: reasoningEffort };
      }
    }
    if (responseFormat === 'json' && req.provider !== 'groq') {
      requestPayload.response_format = { type: 'json_object' };
    }

    const endpoint = `${baseUrl}/chat/completions`;
    let response: Response;
    try {
      response = await fetchImpl(endpoint, {
        method: 'POST',
        headers,
        signal,
        body: JSON.stringify(requestPayload),
      });
      if (response.status === 400 && requestPayload.response_format) {
        const retryPayload = { ...requestPayload };
        delete retryPayload.response_format;
        response = await fetchImpl(endpoint, {
          method: 'POST',
          headers,
          signal,
          body: JSON.stringify(retryPayload),
        });
      }
    } catch {
      throw new AiUpstreamError('Failed to reach upstream AI provider', 'network');
    }

    if (!response.ok) {
      throw new AiUpstreamError(
        `Upstream AI provider returned status ${response.status}`,
        'http',
        response.status,
      );
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new AiUpstreamError('Empty response from upstream AI provider', 'empty');
    }
    return text;
  } finally {
    cleanup();
  }
}

/**
 * Unified AI model listing & filtering layer shared across server proxy and browser direct calls.
 */
export async function executeProviderListModels(req: ProviderModelsRequest): Promise<string[]> {
  const apiKey = req.apiKey.trim();
  const baseUrl = (req.baseUrl?.trim() || DEFAULT_AI_BASE_URLS[req.provider]).replace(/\/+$/, '');
  const fetchImpl = req.fetchImpl ?? globalThis.fetch;
  const { signal, cleanup } = createRequestSignal(req.signal, req.timeoutMs ?? 15_000);

  try {
    if (req.provider === 'gemini') {
      const authMode = req.geminiAuthMode ?? 'header';
      const url =
        authMode === 'query'
          ? `${baseUrl}/models?key=${encodeURIComponent(apiKey)}`
          : `${baseUrl}/models`;
      const headers: Record<string, string> = {};
      if (authMode === 'header') {
        headers['x-goog-api-key'] = apiKey;
      }
      let response: Response;
      try {
        response = await fetchImpl(url, { method: 'GET', headers, signal });
      } catch {
        throw new AiUpstreamError('Failed to reach upstream AI provider', 'network');
      }
      if (!response.ok) {
        throw new AiUpstreamError(
          `Upstream AI provider returned status ${response.status}`,
          'http',
          response.status,
        );
      }
      const data = (await response.json()) as {
        models?: Array<{ name?: string; supportedGenerationMethods?: string[] }>;
      };
      const ids = (data.models ?? [])
        .filter(
          (m) =>
            !m.supportedGenerationMethods ||
            m.supportedGenerationMethods.includes('generateContent'),
        )
        .map((m) => (m.name ?? '').replace(/^models\//, '').trim())
        .filter(
          (id) =>
            Boolean(id) &&
            /^gemini/i.test(id) &&
            !/(image|imagen|tts|audio|video|veo|embedding|aqa|robotics|computer-use|live)/i.test(id),
        );
      return [...new Set(ids)].sort();
    }

    if (req.provider === 'anthropic') {
      const headers: Record<string, string> = {
        'x-api-key': apiKey,
        'anthropic-version': '2023-06-01',
      };
      if (req.anthropicBrowserAccess) {
        headers['anthropic-dangerous-direct-browser-access'] = 'true';
      }
      let response: Response;
      try {
        response = await fetchImpl(`${baseUrl}/models`, { method: 'GET', headers, signal });
      } catch {
        throw new AiUpstreamError('Failed to reach upstream AI provider', 'network');
      }
      if (!response.ok) {
        throw new AiUpstreamError(
          `Upstream AI provider returned status ${response.status}`,
          'http',
          response.status,
        );
      }
      const data = (await response.json()) as { data?: Array<{ id?: string }> };
      const ids = (data.data ?? []).map((m) => (m.id ?? '').trim()).filter(Boolean);
      return [...new Set(ids)].sort();
    }

    const headers: Record<string, string> = {};
    if (apiKey) {
      headers.Authorization = `Bearer ${apiKey}`;
    }
    if (req.provider === 'openrouter') {
      headers['HTTP-Referer'] = req.referer ?? 'http://localhost:5173';
      headers['X-Title'] = 'Chess Review Game';
    }

    let response: Response;
    try {
      response = await fetchImpl(`${baseUrl}/models`, { method: 'GET', headers, signal });
    } catch {
      throw new AiUpstreamError('Failed to reach upstream AI provider', 'network');
    }
    if (!response.ok) {
      throw new AiUpstreamError(
        `Upstream AI provider returned status ${response.status}`,
        'http',
        response.status,
      );
    }

    const data = (await response.json()) as { data?: Array<{ id?: string }> };
    const ids = (data.data ?? [])
      .map((m) => (m.id ?? '').trim())
      .filter(
        (id) =>
          Boolean(id) &&
          !/^(dall-e|tts-|whisper-|text-embedding-|embedding-|omni-moderation|babbage|davinci)/i.test(
            id,
          ),
      );
    return [...new Set(ids)].sort();
  } finally {
    cleanup();
  }
}
