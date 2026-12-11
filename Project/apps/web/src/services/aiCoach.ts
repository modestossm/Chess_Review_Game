import { applyMove, type Square } from '@chess/chess-core';
import { formatScore, type MoveCategory, type OpeningInfo, type ReviewedMove } from '@chess/review-core';

export type AiProvider =
  | 'none'
  | 'openai'
  | 'gemini'
  | 'anthropic'
  | 'groq'
  | 'openrouter'
  | 'openai_oauth'
  | 'custom';

export type CoachTone = 'didactic' | 'casual';
export type ReasoningEffort = 'auto' | 'low' | 'medium' | 'high';

export interface AiCoachConfig {
  provider: AiProvider;
  apiKey: string;
  model: string;
  baseUrl: string;
  tone: CoachTone;
  reasoningEffort?: ReasoningEffort;
  useCorsProxy?: boolean;
}

export interface OpenAiOAuthCapabilities {
  enabled: boolean;
  clientId: string | null;
  authorizeUrl: string;
  tokenUrl: string;
  scopes: string;
}

export interface AiCapabilities {
  proxyEnabled: boolean;
  allowedProxyProviders: Array<'openai' | 'gemini' | 'anthropic' | 'groq' | 'openrouter'>;
  openaiOAuth: OpenAiOAuthCapabilities;
}

export const DEFAULT_MODELS: Record<AiProvider, string> = {
  none: '',
  openai: 'gpt-4o-mini',
  gemini: 'gemini-2.0-flash',
  anthropic: 'claude-3-5-haiku-latest',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'openai/gpt-4o-mini',
  openai_oauth: 'gpt-4o-mini',
  custom: 'llama3.2',
};

export const CURATED_MODELS: Record<AiProvider, string[]> = {
  none: [],
  openai: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'gpt-4.1', 'o4-mini'],
  gemini: ['gemini-2.0-flash', 'gemini-2.5-flash', 'gemini-2.5-pro', 'gemini-1.5-flash'],
  anthropic: [
    'claude-3-5-haiku-latest',
    'claude-3-5-sonnet-latest',
    'claude-3-7-sonnet-latest',
  ],
  groq: [
    'llama-3.3-70b-versatile',
    'llama-3.1-8b-instant',
    'mixtral-8x7b-32768',
  ],
  openrouter: [
    'openai/gpt-4o-mini',
    'anthropic/claude-3.5-haiku',
    'google/gemini-2.0-flash-001',
    'meta-llama/llama-3.3-70b-instruct',
  ],
  openai_oauth: ['gpt-4o-mini', 'gpt-4o', 'gpt-4.1-mini', 'o4-mini'],
  custom: ['llama3.2', 'llama3.1', 'qwen2.5', 'mistral'],
};

export const DEFAULT_BASE_URLS: Record<AiProvider, string> = {
  none: '',
  openai: 'https://api.openai.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  anthropic: 'https://api.anthropic.com/v1',
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  openai_oauth: 'https://api.openai.com/v1',
  custom: 'http://localhost:11434/v1',
};

const AI_CONFIG_STORAGE_KEY = 'chess-review-ai-config';
const PKCE_VERIFIER_SESSION_KEY = 'chess-review-openrouter-pkce-verifier';
const OPENAI_PKCE_VERIFIER_KEY = 'chess-review-openai-pkce-verifier';
const OPENAI_PKCE_STATE_KEY = 'chess-review-openai-pkce-state';

export function getDefaultAiConfig(): AiCoachConfig {
  return {
    provider: 'none',
    apiKey: '',
    model: '',
    baseUrl: '',
    tone: 'didactic',
    reasoningEffort: 'auto',
    useCorsProxy: false,
  };
}

export function loadAiConfig(): AiCoachConfig {
  if (typeof window === 'undefined') {
    return getDefaultAiConfig();
  }
  try {
    const raw = window.localStorage.getItem(AI_CONFIG_STORAGE_KEY);
    if (!raw) {
      return getDefaultAiConfig();
    }
    const parsed = JSON.parse(raw) as Partial<AiCoachConfig>;
    const provider: AiProvider = parsed.provider ?? 'none';
    const effort: ReasoningEffort =
      parsed.reasoningEffort === 'low' ||
      parsed.reasoningEffort === 'medium' ||
      parsed.reasoningEffort === 'high'
        ? parsed.reasoningEffort
        : 'auto';
    return {
      provider,
      apiKey: parsed.apiKey ?? '',
      model: parsed.model ?? DEFAULT_MODELS[provider],
      baseUrl: parsed.baseUrl ?? DEFAULT_BASE_URLS[provider],
      tone: parsed.tone === 'casual' ? 'casual' : 'didactic',
      reasoningEffort: effort,
      useCorsProxy: Boolean(parsed.useCorsProxy),
    };
  } catch {
    return getDefaultAiConfig();
  }
}

export function saveAiConfig(config: AiCoachConfig): void {
  if (typeof window === 'undefined') {
    return;
  }
  window.localStorage.setItem(AI_CONFIG_STORAGE_KEY, JSON.stringify(config));
}

export function clearAiApiKey(): AiCoachConfig {
  const current = loadAiConfig();
  const next: AiCoachConfig = { ...current, apiKey: '', provider: 'none' };
  saveAiConfig(next);
  return next;
}

export function isAiConfigured(config: AiCoachConfig): boolean {
  if (config.provider === 'none') {
    return false;
  }
  if (config.provider === 'custom') {
    return Boolean(config.baseUrl.trim());
  }
  return Boolean(config.apiKey.trim());
}

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Initiates OpenRouter OAuth PKCE flow directly from the browser without any server secret.
 */
export async function startOpenRouterPkceLogin(callbackUrl?: string): Promise<void> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    throw new Error('WebCrypto is required for PKCE login');
  }
  const verifierBytes = new Uint8Array(32);
  window.crypto.getRandomValues(verifierBytes);
  const verifier = base64UrlEncode(verifierBytes);
  const digest = await window.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier),
  );
  const challenge = base64UrlEncode(new Uint8Array(digest));

  window.sessionStorage.setItem(PKCE_VERIFIER_SESSION_KEY, verifier);
  const redirectUri = callbackUrl ?? `${window.location.origin}${window.location.pathname}`;
  const authUrl = new URL('https://openrouter.ai/auth');
  authUrl.searchParams.set('callback_url', redirectUri);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  window.location.assign(authUrl.toString());
}

export function hasPendingOpenRouterPkce(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return Boolean(window.sessionStorage.getItem(PKCE_VERIFIER_SESSION_KEY));
}

/**
 * Exchanges the OpenRouter authorization code for a user-scoped API key stored locally.
 */
export async function completeOpenRouterPkceCallback(code: string): Promise<AiCoachConfig> {
  if (typeof window === 'undefined') {
    throw new Error('Browser environment required');
  }
  const verifier = window.sessionStorage.getItem(PKCE_VERIFIER_SESSION_KEY);
  if (!verifier) {
    throw new Error('Missing PKCE verifier');
  }

  const res = await fetch('https://openrouter.ai/api/v1/auth/keys', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      code,
      code_verifier: verifier,
      code_challenge_method: 'S256',
    }),
  });

  if (!res.ok) {
    throw new Error(`OpenRouter PKCE exchange failed (${res.status})`);
  }

  const data = (await res.json()) as { key?: string };
  if (!data.key) {
    throw new Error('OpenRouter response missing API key');
  }

  window.sessionStorage.removeItem(PKCE_VERIFIER_SESSION_KEY);
  const existing = loadAiConfig();
  const next: AiCoachConfig = {
    ...existing,
    provider: 'openrouter',
    apiKey: data.key,
    model: existing.provider === 'openrouter' && existing.model ? existing.model : DEFAULT_MODELS.openrouter,
    baseUrl: DEFAULT_BASE_URLS.openrouter,
  };
  saveAiConfig(next);
  return next;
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
    const res = await fetch('/api/ai/capabilities', { credentials: 'include' });
    if (!res.ok) return fallback;
    return (await res.json()) as AiCapabilities;
  } catch {
    return fallback;
  }
}

/**
 * Fetches available chat/generation models directly from the configured provider
 * (or via the stateless CORS proxy if enabled).
 */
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
    const res = await fetch('/api/ai/proxy/models', {
      method: 'POST',
      credentials: 'include',
      signal,
      headers: {
        'Content-Type': 'application/json',
        'x-provider-api-key': key,
      },
      body: JSON.stringify({ provider: proxyProvider }),
    });
    if (!res.ok) {
      throw new Error(`Failed to fetch models via proxy (${res.status})`);
    }
    const data = (await res.json()) as { models?: string[] };
    const list = (data.models ?? []).filter(Boolean);
    return list.length > 0 ? list : CURATED_MODELS[provider];
  }

  if (provider === 'gemini') {
    const res = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      signal,
      headers: { 'x-goog-api-key': key },
    });
    if (!res.ok) {
      throw new Error(`Gemini models error (${res.status})`);
    }
    const data = (await res.json()) as {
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
    const unique = [...new Set(ids)].sort();
    return unique.length > 0 ? unique : CURATED_MODELS.gemini;
  }

  if (provider === 'anthropic') {
    const res = await fetch(`${baseUrl}/models`, {
      method: 'GET',
      signal,
      headers: {
        'x-api-key': key,
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
    });
    if (!res.ok) {
      throw new Error(`Anthropic models error (${res.status})`);
    }
    const data = (await res.json()) as { data?: Array<{ id?: string }> };
    const unique = [...new Set((data.data ?? []).map((m) => (m.id ?? '').trim()).filter(Boolean))].sort();
    return unique.length > 0 ? unique : CURATED_MODELS.anthropic;
  }

  const headers: Record<string, string> = {};
  if (key) {
    headers.Authorization = `Bearer ${key}`;
  }
  if (provider === 'openrouter') {
    headers['HTTP-Referer'] =
      typeof window !== 'undefined' ? window.location.origin : 'https://chess-review.local';
    headers['X-Title'] = 'Chess Review Game';
  }

  const res = await fetch(`${baseUrl}/models`, {
    method: 'GET',
    signal,
    headers,
  });
  if (!res.ok) {
    throw new Error(`Models error (${res.status})`);
  }
  const data = (await res.json()) as { data?: Array<{ id?: string }> };
  const unique = [
    ...new Set(
      (data.data ?? [])
        .map((m) => (m.id ?? '').trim())
        .filter(
          (id) =>
            Boolean(id) &&
            !/^(dall-e|tts-|whisper-|text-embedding-|embedding-|omni-moderation|babbage|davinci)/i.test(
              id,
            ),
        ),
    ),
  ].sort();
  return unique.length > 0 ? unique : CURATED_MODELS[provider];
}

/**
 * Initiates OpenAI OAuth (OIDC + PKCE) flow ("Sign in with ChatGPT") in the browser.
 */
export async function startOpenAiOAuthPkceLogin(
  oauthConfig: OpenAiOAuthCapabilities,
  callbackUrl?: string,
): Promise<void> {
  if (!oauthConfig.enabled || !oauthConfig.clientId) {
    throw new Error('OpenAI OAuth client is not configured on the server.');
  }
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    throw new Error('WebCrypto is required for OIDC PKCE login');
  }
  const verifierBytes = new Uint8Array(32);
  window.crypto.getRandomValues(verifierBytes);
  const verifier = base64UrlEncode(verifierBytes);
  const digest = await window.crypto.subtle.digest(
    'SHA-256',
    new TextEncoder().encode(verifier),
  );
  const challenge = base64UrlEncode(new Uint8Array(digest));

  const stateBytes = new Uint8Array(16);
  window.crypto.getRandomValues(stateBytes);
  const state = base64UrlEncode(stateBytes);

  window.sessionStorage.setItem(OPENAI_PKCE_VERIFIER_KEY, verifier);
  window.sessionStorage.setItem(OPENAI_PKCE_STATE_KEY, state);

  const redirectUri = callbackUrl ?? `${window.location.origin}${window.location.pathname}`;
  const authUrl = new URL(oauthConfig.authorizeUrl);
  authUrl.searchParams.set('response_type', 'code');
  authUrl.searchParams.set('client_id', oauthConfig.clientId);
  authUrl.searchParams.set('redirect_uri', redirectUri);
  authUrl.searchParams.set('scope', oauthConfig.scopes);
  authUrl.searchParams.set('state', state);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  window.location.assign(authUrl.toString());
}

export function hasPendingOpenAiOAuthPkce(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  return Boolean(
    window.sessionStorage.getItem(OPENAI_PKCE_VERIFIER_KEY) &&
      window.sessionStorage.getItem(OPENAI_PKCE_STATE_KEY),
  );
}

/**
 * Completes OpenAI OAuth (OIDC + PKCE) callback and stores the token locally on the client.
 */
export async function completeOpenAiOAuthCallback(
  code: string,
  state: string,
  oauthConfig: OpenAiOAuthCapabilities,
  callbackUrl?: string,
): Promise<AiCoachConfig> {
  if (typeof window === 'undefined') {
    throw new Error('Browser environment required');
  }
  const verifier = window.sessionStorage.getItem(OPENAI_PKCE_VERIFIER_KEY);
  const expectedState = window.sessionStorage.getItem(OPENAI_PKCE_STATE_KEY);
  if (!verifier || !expectedState || state !== expectedState) {
    throw new Error('Invalid or missing OpenAI OAuth PKCE state');
  }
  if (!oauthConfig.clientId) {
    throw new Error('Missing OpenAI OAuth clientId');
  }

  const redirectUri = callbackUrl ?? `${window.location.origin}${window.location.pathname}`;
  const body = new URLSearchParams({
    grant_type: 'authorization_code',
    client_id: oauthConfig.clientId,
    code,
    code_verifier: verifier,
    redirect_uri: redirectUri,
  });

  const res = await fetch(oauthConfig.tokenUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: body.toString(),
  });
  if (!res.ok) {
    throw new Error(`OpenAI OAuth token exchange failed (${res.status})`);
  }

  const data = (await res.json()) as { access_token?: string };
  if (!data.access_token) {
    throw new Error('OpenAI OAuth response missing access_token');
  }

  window.sessionStorage.removeItem(OPENAI_PKCE_VERIFIER_KEY);
  window.sessionStorage.removeItem(OPENAI_PKCE_STATE_KEY);

  const existing = loadAiConfig();
  const next: AiCoachConfig = {
    ...existing,
    provider: 'openai_oauth',
    apiKey: data.access_token,
    model:
      existing.provider === 'openai_oauth' && existing.model
        ? existing.model
        : DEFAULT_MODELS.openai_oauth,
    baseUrl: DEFAULT_BASE_URLS.openai_oauth,
  };
  saveAiConfig(next);
  return next;
}

const PT_PIECE_MAP: Record<string, string> = {
  R: 'K',
  D: 'Q',
  T: 'R',
  C: 'N',
  B: 'B',
};

function normalizeCandidateToken(token: string): string[] {
  const cleaned = token.replace(/^[("'«]+|[)"'».,!?;:]+$/g, '');
  if (!cleaned || cleaned.length < 2) {
    return [];
  }

  const candidates = new Set<string>();
  const normalizedZeroCastle = cleaned.replace(/^0-0-0$/, 'O-O-O').replace(/^0-0$/, 'O-O');
  candidates.add(normalizedZeroCastle);

  const firstChar = normalizedZeroCastle[0];
  if (firstChar && PT_PIECE_MAP[firstChar]) {
    candidates.add(`${PT_PIECE_MAP[firstChar]}${normalizedZeroCastle.slice(1)}`);
  }

  // Also test stripping trailing ?/!
  for (const item of [...candidates]) {
    candidates.add(item.replace(/[!?]+$/, ''));
  }

  return [...candidates];
}

export interface CandidateMoveMatch {
  san: string;
  uci: string;
  fenAfter: string;
}

/**
 * Extracts a legal candidate move mentioned in a user's question (supporting EN & PT-BR piece letters).
 */
export function extractCandidateMoveFromQuestion(
  fen: string,
  question: string,
): CandidateMoveMatch | null {
  const tokens = question.trim().split(/\s+/);
  for (const rawToken of tokens) {
    for (const candidate of normalizeCandidateToken(rawToken)) {
      if (/^[a-h][1-8][a-h][1-8][qrbn]?$/.test(candidate)) {
        const appliedUci = applyMove(fen, {
          from: candidate.slice(0, 2) as Square,
          to: candidate.slice(2, 4) as Square,
          promotion: candidate[4] as 'q' | 'r' | 'b' | 'n' | undefined,
        });
        if (appliedUci) {
          return {
            san: appliedUci.move.san,
            uci: appliedUci.move.uci,
            fenAfter: appliedUci.fenAfter,
          };
        }
      }

      const applied = applyMove(fen, candidate);
      if (applied) {
        return {
          san: applied.move.san,
          uci: applied.move.uci,
          fenAfter: applied.fenAfter,
        };
      }
    }
  }
  return null;
}

export interface AiExplainPayload {
  move: ReviewedMove;
  locale: 'pt-BR' | 'en';
  tone: CoachTone;
  opening?: OpeningInfo | null;
  question?: string;
  candidateVerification?: {
    candidateSan: string;
    candidateEval: string;
    candidateLineSan: string[];
  };
}

export interface AiExplanationResult {
  text: string;
  model: string;
  provider: AiProvider;
  engineEval: string;
  generatedByAi: true;
}

const CATEGORY_TEXT: Record<'pt-BR' | 'en', Record<MoveCategory, string>> = {
  'pt-BR': {
    brilliant: 'Brilhante (!!)',
    great: 'Ótimo (!)',
    best: 'Melhor',
    excellent: 'Excelente',
    good: 'Bom',
    book: 'Teórico',
    inaccuracy: 'Imprecisão (?!) ',
    mistake: 'Erro (?)',
    miss: 'Chance perdida (✕)',
    blunder: 'Blunder (??)',
  },
  en: {
    brilliant: 'Brilliant (!!)',
    great: 'Great (!)',
    best: 'Best',
    excellent: 'Excellent',
    good: 'Good',
    book: 'Book',
    inaccuracy: 'Inaccuracy (?!) ',
    mistake: 'Mistake (?)',
    miss: 'Miss (✕)',
    blunder: 'Blunder (??)',
  },
};

export function buildAiCoachPrompt(payload: AiExplainPayload): {
  system: string;
  user: string;
  engineEval: string;
} {
  const { move, locale, tone, opening, question, candidateVerification } = payload;
  const evalBefore = formatScore(move.evalBefore);
  const evalAfter = formatScore(move.evalAfter);
  const category: MoveCategory = move.category ?? 'good';
  const catLabel = CATEGORY_TEXT[locale][category];
  const pvText = move.pvSan && move.pvSan.length > 0 ? move.pvSan.join(' ') : move.bestMoveSan ?? move.bestMoveUci ?? '—';
  const factsText = (move.tacticalFacts ?? []).join(', ') || 'none';

  const system =
    locale === 'pt-BR'
      ? `Você é um Coach de Xadrez ${tone === 'casual' ? 'descontraído e encorajador' : 'didático e claro'}. Nunca invente variantes ou altere a classificação já decidida pelo Stockfish. Use APENAS os dados fornecidos e responda em no máximo 2 frases diretas.`
      : `You are a ${tone === 'casual' ? 'friendly, casual' : 'clear, didactic'} Chess Coach. Never invent variations or override Stockfish's classification. Use ONLY the provided engine data and reply in at most 2 concise sentences.`;

  const lines = [
    `FEN_BEFORE: ${move.fenBefore}`,
    `FEN_AFTER: ${move.fenAfter}`,
    `PLAYED_MOVE: ${move.moveNumber}${move.color === 'w' ? '.' : '...'} ${move.san}`,
    `CLASSIFICATION: ${catLabel}`,
    `BEST_MOVE: ${move.bestMoveSan ?? move.bestMoveUci ?? '—'}`,
    `EVAL_BEFORE: ${evalBefore} | EVAL_AFTER: ${evalAfter} | WIN_LOSS: ${move.winLoss}%`,
    `BEST_LINE_SAN: ${pvText}`,
    `TACTICAL_FACTS: ${factsText}`,
  ];

  if (opening) {
    lines.push(`OPENING: ${opening.eco} ${opening.name}`);
  }
  if (candidateVerification) {
    lines.push(
      `USER_CANDIDATE_VERIFIED_BY_STOCKFISH: ${candidateVerification.candidateSan} -> eval ${candidateVerification.candidateEval}, line: ${candidateVerification.candidateLineSan.join(' ') || '—'}`,
    );
  }
  if (question) {
    lines.push(`USER_QUESTION: ${question}`);
  }

  return {
    system,
    user: lines.join('\n'),
    engineEval: evalAfter,
  };
}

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

async function callViaStatelessProxy(params: {
  provider: AiProvider;
  apiKey: string;
  model: string;
  system: string;
  user: string;
  engineEval: string;
  reasoningEffort: ReasoningEffort;
  signal?: AbortSignal;
}): Promise<AiExplanationResult> {
  const proxyProvider = params.provider === 'openai_oauth' ? 'openai' : params.provider;
  const res = await fetch('/api/ai/proxy/explain', {
    method: 'POST',
    credentials: 'include',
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
      temperature: 0.3,
      maxTokens: 350,
      reasoningEffort: params.reasoningEffort,
    }),
  });
  if (!res.ok) {
    throw new Error(`Stateless AI proxy error ${res.status}`);
  }
  const data = (await res.json()) as { text?: string };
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

/**
 * Calls the user's configured client-side AI provider (OpenAI-compatible, Gemini, or Anthropic)
 * to explain an engine-evaluated move or answer a verified variation question.
 */
export async function explainMoveWithAi(
  payload: AiExplainPayload,
  config: AiCoachConfig,
  signal?: AbortSignal,
): Promise<AiExplanationResult> {
  if (!isAiConfigured(config)) {
    throw new Error('AI provider not configured');
  }

  const model = config.model.trim() || DEFAULT_MODELS[config.provider];
  const baseUrl = (config.baseUrl.trim() || DEFAULT_BASE_URLS[config.provider]).replace(/\/+$/, '');
  const effort: ReasoningEffort = config.reasoningEffort ?? 'auto';
  const { system, user, engineEval } = buildAiCoachPrompt(payload);

  // Optional stateless server CORS proxy (key passed strictly via header, never stored or logged)
  if (config.useCorsProxy && config.provider !== 'custom' && config.provider !== 'none') {
    return callViaStatelessProxy({
      provider: config.provider,
      apiKey: config.apiKey,
      model,
      system,
      user,
      engineEval,
      reasoningEffort: effort,
      signal,
    });
  }

  const tryDirectThenProxyOnCors = async (directFn: () => Promise<AiExplanationResult>) => {
    try {
      return await directFn();
    } catch (err) {
      if (
        err instanceof TypeError &&
        config.provider !== 'custom' &&
        config.provider !== 'none' &&
        config.apiKey.trim()
      ) {
        // Browser CORS or network restriction on direct provider endpoint: try stateless proxy if available
        return callViaStatelessProxy({
          provider: config.provider,
          apiKey: config.apiKey,
          model,
          system,
          user,
          engineEval,
          reasoningEffort: effort,
          signal,
        });
      }
      throw err;
    }
  };

  if (config.provider === 'gemini') {
    return tryDirectThenProxyOnCors(async () => {
      const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.apiKey.trim())}`;
      const baseGenerationConfig: Record<string, unknown> = {
        temperature: 0.3,
        // Keep generous maxOutputTokens across all Gemini models so internal thinking never triggers MAX_TOKENS.
        maxOutputTokens: 8192,
      };

      const generationConfigWithThinking: Record<string, unknown> = { ...baseGenerationConfig };
      let hasThinkingConfig = false;
      if (effort !== 'auto') {
        if (isGemini25ThinkingModel(model)) {
          const budgetMap: Record<Exclude<ReasoningEffort, 'auto'>, number> = {
            low: 256,
            medium: 1024,
            high: 2048,
          };
          generationConfigWithThinking.thinkingConfig = { thinkingBudget: budgetMap[effort] };
          hasThinkingConfig = true;
        } else if (isGeminiNextGenThinkingModel(model)) {
          generationConfigWithThinking.thinkingConfig = {
            thinkingLevel: effort.toUpperCase(),
          };
          hasThinkingConfig = true;
        }
      }

      const sendGemini = (genConfig: Record<string, unknown>) =>
        fetch(endpoint, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          signal,
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: system }] },
            contents: [{ role: 'user', parts: [{ text: user }] }],
            generationConfig: genConfig,
          }),
        });

      let res = await sendGemini(generationConfigWithThinking);
      if (res.status === 400 && hasThinkingConfig) {
        // Fallback cleanly if a specific Gemini variant rejects thinkingConfig
        res = await sendGemini(baseGenerationConfig);
      }

      if (!res.ok) {
        let errDetail = `Gemini error ${res.status}`;
        try {
          const errJson = (await res.json()) as { error?: { message?: string } };
          if (errJson?.error?.message) {
            errDetail = `Gemini ${res.status}: ${errJson.error.message.slice(0, 140)}`;
          }
        } catch {
          // ignore non-JSON body
        }
        throw new Error(errDetail);
      }
      const data = (await res.json()) as {
        candidates?: Array<{
          finishReason?: string;
          content?: { parts?: Array<{ text?: string; thought?: boolean }> };
        }>;
        promptFeedback?: { blockReason?: string };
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
        const reason = candidate?.finishReason ?? data.promptFeedback?.blockReason ?? 'NO_TEXT';
        throw new Error(`Empty Gemini response (${reason})`);
      }
      return { text, model, provider: config.provider, engineEval, generatedByAi: true };
    });
  }

  if (config.provider === 'anthropic') {
    return tryDirectThenProxyOnCors(async () => {
      const useThinking = effort !== 'auto' && isAnthropicThinkingModel(model);
      const budgetMap: Record<Exclude<ReasoningEffort, 'auto'>, number> = {
        low: 1024,
        medium: 2048,
        high: 4096,
      };
      const anthropicBody: Record<string, unknown> = {
        model,
        max_tokens: useThinking
          ? budgetMap[effort as Exclude<ReasoningEffort, 'auto'>] + 400
          : 350,
        system,
        messages: [{ role: 'user', content: user }],
      };
      if (useThinking) {
        anthropicBody.thinking = {
          type: 'enabled',
          budget_tokens: budgetMap[effort as Exclude<ReasoningEffort, 'auto'>],
        };
      }

      const res = await fetch(`${baseUrl}/messages`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'x-api-key': config.apiKey.trim(),
          'anthropic-version': '2023-06-01',
          'anthropic-dangerous-direct-browser-access': 'true',
        },
        signal,
        body: JSON.stringify(anthropicBody),
      });
      if (!res.ok) {
        throw new Error(`Anthropic error ${res.status}`);
      }
      const data = (await res.json()) as {
        content?: Array<{ type?: string; text?: string }>;
      };
      const text = data.content?.find((c) => c.type === 'text')?.text?.trim();
      if (!text) {
        throw new Error('Empty Anthropic response');
      }
      return { text, model, provider: config.provider, engineEval, generatedByAi: true };
    });
  }

  // OpenAI, Groq, OpenRouter, OpenAI OAuth, or custom OpenAI-compatible (Ollama / LM Studio)
  return tryDirectThenProxyOnCors(async () => {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
    };
    if (config.apiKey.trim()) {
      headers.Authorization = `Bearer ${config.apiKey.trim()}`;
    }
    if (config.provider === 'openrouter') {
      headers['HTTP-Referer'] =
        typeof window !== 'undefined' ? window.location.origin : 'https://chess-review.local';
      headers['X-Title'] = 'Chess Review Game';
    }

    const reasoningModel = isOpenAiReasoningModel(model);
    const requestPayload: Record<string, unknown> = {
      model,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    };

    if (reasoningModel) {
      requestPayload.max_completion_tokens = 900;
      if (effort !== 'auto') {
        requestPayload.reasoning_effort = effort;
      }
    } else {
      requestPayload.temperature = 0.3;
      requestPayload.max_tokens = 350;
      if (config.provider === 'openrouter' && effort !== 'auto') {
        requestPayload.reasoning = { effort };
      }
    }

    const res = await fetch(`${baseUrl}/chat/completions`, {
      method: 'POST',
      headers,
      signal,
      body: JSON.stringify(requestPayload),
    });
    if (!res.ok) {
      throw new Error(`OpenAI-compatible error ${res.status}`);
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
    };
    const text = data.choices?.[0]?.message?.content?.trim();
    if (!text) {
      throw new Error('Empty AI response');
    }

    return { text, model, provider: config.provider, engineEval, generatedByAi: true };
  });
}
