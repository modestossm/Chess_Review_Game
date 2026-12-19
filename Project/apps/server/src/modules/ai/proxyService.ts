import { z } from 'zod';
import { AppError, BadRequestError } from '../../shared/errors.js';

export const ALLOWED_PROXY_PROVIDERS = [
  'openai',
  'gemini',
  'anthropic',
  'groq',
  'openrouter',
] as const;

export type AllowedProxyProvider = (typeof ALLOWED_PROXY_PROVIDERS)[number];

export const REASONING_EFFORTS = ['auto', 'low', 'medium', 'high'] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];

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

function isOpenAiReasoningModel(model: string): boolean {
  return /^(o1|o3|o4|gpt-5)/i.test(model);
}

function isGemini25ThinkingModel(model: string): boolean {
  return /gemini-2\.5|thinking/i.test(model);
}

function isGeminiNextGenThinkingModel(model: string): boolean {
  return /gemini-([3-9]|[1-9]\d)|neon|hydrogen/i.test(model);
}

function isAnthropicThinkingModel(model: string): boolean {
  return /claude-(3-7|sonnet-4|opus-4|haiku-4|4)/i.test(model);
}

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

const OPENAI_COMPATIBLE_URLS: Record<
  Exclude<AllowedProxyProvider, 'gemini' | 'anthropic'>,
  string
> = {
  openai: 'https://api.openai.com/v1/chat/completions',
  groq: 'https://api.groq.com/openai/v1/chat/completions',
  openrouter: 'https://openrouter.ai/api/v1/chat/completions',
};

/**
 * Stateless BYOK forwarding service: never stores, caches, or logs the caller's API key.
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

    const signal = AbortSignal.timeout(90_000);

    if (input.provider === 'gemini') {
      const endpoint = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(input.model)}:generateContent`;
      const baseGenerationConfig: Record<string, unknown> = {
        temperature: input.temperature,
        maxOutputTokens: Math.min(16384, Math.max(8192, input.maxTokens * 2)),
      };
      if (input.responseFormat === 'json') {
        baseGenerationConfig.responseMimeType = 'application/json';
      }
      const generationConfigWithThinking: Record<string, unknown> = { ...baseGenerationConfig };
      let hasThinkingConfig = false;
      if (input.reasoningEffort !== 'auto') {
        if (isGemini25ThinkingModel(input.model)) {
          const budgetMap: Record<Exclude<ReasoningEffort, 'auto'>, number> = {
            low: 256,
            medium: 1024,
            high: 2048,
          };
          generationConfigWithThinking.thinkingConfig = {
            thinkingBudget: budgetMap[input.reasoningEffort],
          };
          hasThinkingConfig = true;
        } else if (isGeminiNextGenThinkingModel(input.model)) {
          generationConfigWithThinking.thinkingConfig = {
            thinkingLevel: input.reasoningEffort.toUpperCase(),
          };
          hasThinkingConfig = true;
        }
      }

      const sendGemini = (genConfig: Record<string, unknown>) =>
        this.fetchImpl(endpoint, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': apiKey,
          },
          signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: input.system }] },
            contents: [{ role: 'user', parts: [{ text: input.user }] }],
            generationConfig: genConfig,
          }),
        });

      let response: Response;
      try {
        response = await sendGemini(generationConfigWithThinking);
        if (response.status === 400 && hasThinkingConfig) {
          response = await sendGemini(baseGenerationConfig);
        }
        if (response.status === 400 && input.responseFormat === 'json') {
          const fallbackConfig = { ...baseGenerationConfig };
          delete fallbackConfig.responseMimeType;
          response = await sendGemini(fallbackConfig);
        }
      } catch {
        throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Failed to reach upstream AI provider');
      }

      if (!response.ok) {
        throw new AppError(
          502,
          'AI_UPSTREAM_ERROR',
          `Upstream AI provider returned status ${response.status}`,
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
        throw new AppError(
          502,
          'AI_UPSTREAM_ERROR',
          `Empty response from upstream AI provider (${candidate?.finishReason ?? 'NO_TEXT'})`,
        );
      }
      return { text, model: input.model, provider: input.provider };
    }

    if (input.provider === 'anthropic') {
      const useThinking =
        input.reasoningEffort !== 'auto' && isAnthropicThinkingModel(input.model);
      const budgetMap: Record<Exclude<ReasoningEffort, 'auto'>, number> = {
        low: 1024,
        medium: 2048,
        high: 4096,
      };
      const anthropicBody: Record<string, unknown> = {
        model: input.model,
        max_tokens: useThinking
          ? budgetMap[input.reasoningEffort as Exclude<ReasoningEffort, 'auto'>] + input.maxTokens
          : input.maxTokens,
        system: input.system,
        messages: [{ role: 'user', content: input.user }],
      };
      if (useThinking) {
        anthropicBody.thinking = {
          type: 'enabled',
          budget_tokens: budgetMap[input.reasoningEffort as Exclude<ReasoningEffort, 'auto'>],
        };
      }

      let response: Response;
      try {
        response = await this.fetchImpl('https://api.anthropic.com/v1/messages', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          signal,
          body: JSON.stringify(anthropicBody),
        });
      } catch {
        throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Failed to reach upstream AI provider');
      }

      if (!response.ok) {
        throw new AppError(
          502,
          'AI_UPSTREAM_ERROR',
          `Upstream AI provider returned status ${response.status}`,
        );
      }

      const data = (await response.json()) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      const text = data.content?.find((c) => c.type === 'text')?.text?.trim();
      if (!text) {
        throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Empty response from upstream AI provider');
      }
      return { text, model: input.model, provider: input.provider };
    }

    const endpoint = OPENAI_COMPATIBLE_URLS[input.provider];
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${apiKey}`,
    };
    if (input.provider === 'openrouter') {
      headers['HTTP-Referer'] = this.appOrigin;
      headers['X-Title'] = 'Chess Review Game';
    }

    const reasoningModel = isOpenAiReasoningModel(input.model);
    const requestPayload: Record<string, unknown> = {
      model: input.model,
      messages: [
        { role: 'system', content: input.system },
        { role: 'user', content: input.user },
      ],
    };

    if (reasoningModel) {
      requestPayload.max_completion_tokens = Math.max(input.maxTokens, 900);
      if (input.reasoningEffort !== 'auto') {
        requestPayload.reasoning_effort = input.reasoningEffort;
      }
    } else {
      requestPayload.temperature = input.temperature;
      requestPayload.max_tokens = input.maxTokens;
      if (input.provider === 'openrouter' && input.reasoningEffort !== 'auto') {
        requestPayload.reasoning = { effort: input.reasoningEffort };
      }
    }
    if (input.responseFormat === 'json' && input.provider !== 'groq') {
      requestPayload.response_format = { type: 'json_object' };
    }

    let response: Response;
    try {
      response = await this.fetchImpl(endpoint, {
        method: 'POST',
        headers,
        signal,
        body: JSON.stringify(requestPayload),
      });
      if (response.status === 400 && requestPayload.response_format) {
        const retryPayload = { ...requestPayload };
        delete retryPayload.response_format;
        response = await this.fetchImpl(endpoint, {
          method: 'POST',
          headers,
          signal,
          body: JSON.stringify(retryPayload),
        });
      }
    } catch {
      throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Failed to reach upstream AI provider');
    }

    if (!response.ok) {
      throw new AppError(
        502,
        'AI_UPSTREAM_ERROR',
        `Upstream AI provider returned status ${response.status}`,
      );
    }

    const data = (await response.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Empty response from upstream AI provider');
    }
    return { text, model: input.model, provider: input.provider };
  }

  async forwardListModels(input: ProxyModelsInput, rawApiKey: string): Promise<string[]> {
    const apiKey = rawApiKey.trim();
    if (!apiKey) {
      throw new BadRequestError('Missing x-provider-api-key header', 'MISSING_PROVIDER_KEY');
    }

    const signal = AbortSignal.timeout(15_000);

    if (input.provider === 'gemini') {
      let response: Response;
      try {
        response = await this.fetchImpl(
          'https://generativelanguage.googleapis.com/v1beta/models',
          {
            method: 'GET',
            headers: { 'x-goog-api-key': apiKey },
            signal,
          },
        );
      } catch {
        throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Failed to reach upstream AI provider');
      }
      if (!response.ok) {
        throw new AppError(
          502,
          'AI_UPSTREAM_ERROR',
          `Upstream AI provider returned status ${response.status}`,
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

    if (input.provider === 'anthropic') {
      let response: Response;
      try {
        response = await this.fetchImpl('https://api.anthropic.com/v1/models', {
          method: 'GET',
          headers: {
            'x-api-key': apiKey,
            'anthropic-version': '2023-06-01',
          },
          signal,
        });
      } catch {
        throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Failed to reach upstream AI provider');
      }
      if (!response.ok) {
        throw new AppError(
          502,
          'AI_UPSTREAM_ERROR',
          `Upstream AI provider returned status ${response.status}`,
        );
      }
      const data = (await response.json()) as {
        data?: Array<{ id?: string }>;
      };
      const ids = (data.data ?? []).map((m) => (m.id ?? '').trim()).filter(Boolean);
      return [...new Set(ids)].sort();
    }

    const modelsUrlMap: Record<
      Exclude<AllowedProxyProvider, 'gemini' | 'anthropic'>,
      string
    > = {
      openai: 'https://api.openai.com/v1/models',
      groq: 'https://api.groq.com/openai/v1/models',
      openrouter: 'https://openrouter.ai/api/v1/models',
    };

    const headers: Record<string, string> = {
      Authorization: `Bearer ${apiKey}`,
    };
    if (input.provider === 'openrouter') {
      headers['HTTP-Referer'] = this.appOrigin;
      headers['X-Title'] = 'Chess Review Game';
    }

    let response: Response;
    try {
      response = await this.fetchImpl(modelsUrlMap[input.provider], {
        method: 'GET',
        headers,
        signal,
      });
    } catch {
      throw new AppError(502, 'AI_UPSTREAM_ERROR', 'Failed to reach upstream AI provider');
    }
    if (!response.ok) {
      throw new AppError(
        502,
        'AI_UPSTREAM_ERROR',
        `Upstream AI provider returned status ${response.status}`,
      );
    }

    const data = (await response.json()) as {
      data?: Array<{ id?: string }>;
    };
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
  }
}
