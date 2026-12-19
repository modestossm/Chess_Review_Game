import { applyMove, INITIAL_FEN, type Square } from '@chess/chess-core';
import {
  formatHolisticDigestForPrompt,
  formatReferencesForPrompt,
  formatScore,
  validateStudyLesson,
  type CompactMoveDigest,
  type DecisiveMomentType,
  type GamePhase,
  type HolisticGameDigest,
  type MatchedGameReferences,
  type MoveCategory,
  type OpeningInfo,
  type RawStudyLessonInput,
  type ReviewedMove,
  type StudyLength,
  type StudyLesson,
  type StudyPerspective,
} from '@chess/review-core';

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
  maxTokens?: number;
  responseFormat?: 'text' | 'json';
  temperature?: number;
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
      temperature: params.temperature ?? 0.3,
      maxTokens: params.maxTokens ?? 350,
      reasoningEffort: params.reasoningEffort,
      responseFormat: params.responseFormat ?? 'text',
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

interface CallAiProviderParams {
  system: string;
  user: string;
  engineEval: string;
  maxTokens?: number;
  temperature?: number;
  responseFormat?: 'text' | 'json';
  signal?: AbortSignal;
}

async function callAiProvider(
  params: CallAiProviderParams,
  config: AiCoachConfig,
): Promise<AiExplanationResult> {
  if (!isAiConfigured(config)) {
    throw new Error('AI provider not configured');
  }

  const model = config.model.trim() || DEFAULT_MODELS[config.provider];
  const baseUrl = (config.baseUrl.trim() || DEFAULT_BASE_URLS[config.provider]).replace(/\/+$/, '');
  const effort: ReasoningEffort = config.reasoningEffort ?? 'auto';
  const maxTokens = params.maxTokens ?? 350;
  const temperature = params.temperature ?? 0.3;
  const responseFormat = params.responseFormat ?? 'text';
  const { system, user, engineEval } = params;

  // Enforce a 90s client-side timeout combined with caller abort signal so stalled models never spin forever.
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

  const run = async (): Promise<AiExplanationResult> => {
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
        maxTokens,
        temperature,
        responseFormat,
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
          return callViaStatelessProxy({
            provider: config.provider,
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
        }
        throw err;
      }
    };

    if (config.provider === 'gemini') {
      return tryDirectThenProxyOnCors(async () => {
        const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.apiKey.trim())}`;
        const baseGenerationConfig: Record<string, unknown> = {
          temperature,
          // Keep generous maxOutputTokens across all Gemini models so internal thinking never triggers MAX_TOKENS.
          maxOutputTokens: Math.min(16384, Math.max(8192, maxTokens * 2)),
        };
        if (responseFormat === 'json') {
          baseGenerationConfig.responseMimeType = 'application/json';
        }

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
          res = await sendGemini(baseGenerationConfig);
        }
        if (res.status === 400 && responseFormat === 'json') {
          const noMimeConfig = { ...baseGenerationConfig };
          delete noMimeConfig.responseMimeType;
          res = await sendGemini(noMimeConfig);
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
            ? budgetMap[effort as Exclude<ReasoningEffort, 'auto'>] + maxTokens
            : maxTokens,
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
        requestPayload.max_completion_tokens = Math.max(maxTokens, 900);
        if (effort !== 'auto') {
          requestPayload.reasoning_effort = effort;
        }
      } else {
        requestPayload.temperature = temperature;
        requestPayload.max_tokens = maxTokens;
        if (config.provider === 'openrouter' && effort !== 'auto') {
          requestPayload.reasoning = { effort };
        }
      }
      if (responseFormat === 'json' && config.provider !== 'groq') {
        requestPayload.response_format = { type: 'json_object' };
      }

      let res = await fetch(`${baseUrl}/chat/completions`, {
        method: 'POST',
        headers,
        signal,
        body: JSON.stringify(requestPayload),
      });
      if (res.status === 400 && requestPayload.response_format) {
        const retryPayload = { ...requestPayload };
        delete retryPayload.response_format;
        res = await fetch(`${baseUrl}/chat/completions`, {
          method: 'POST',
          headers,
          signal,
          body: JSON.stringify(retryPayload),
        });
      }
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
  };

  try {
    return await run();
  } catch (err) {
    if (timedOut) {
      throw new Error('AI request timed out (90s)');
    }
    throw err;
  } finally {
    clearTimeout(timeoutId);
    params.signal?.removeEventListener('abort', onCallerAbort);
  }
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
  const { system, user, engineEval } = buildAiCoachPrompt(payload);
  return callAiProvider(
    {
      system,
      user,
      engineEval,
      maxTokens: 350,
      temperature: 0.3,
      responseFormat: 'text',
      signal,
    },
    config,
  );
}

// ---------------------------------------------------------------------------
// Holistic Full-Game AI Review
// ---------------------------------------------------------------------------

export type HolisticCoverageMode = 'hybrid' | 'full';

export interface HolisticPlayerAssessment {
  summary: string;
  strength: string;
  weakness: string;
}

export interface HolisticPhaseReview {
  phase: GamePhase;
  verdict: string;
  narrative: string;
  keyLesson: string;
}

export interface HolisticDecisiveMoment {
  ply: number;
  type: DecisiveMomentType;
  title: string;
  impact: string;
  betterIdea?: string;
}

export interface HolisticMoveNote {
  ply: number;
  contextNote: string;
  connectionToGame?: string;
}

export interface HolisticTechniqueItem {
  id?: string;
  name: string;
  explanation: string;
  relatedPlies: number[];
  source: 'curated' | 'ai';
}

export interface HolisticHistoricalGameItem {
  id?: string;
  title: string;
  meta: string;
  connection: string;
  takeaway: string;
  source: 'curated' | 'ai';
}

export interface HolisticStudyPlanItem {
  title: string;
  reason: string;
  focusArea: 'opening' | 'middlegame' | 'endgame' | 'tactics' | 'calculation';
}

export interface HolisticAiReport {
  headline: string;
  characterTags: string[];
  executiveSummary: string;
  whiteAssessment: HolisticPlayerAssessment;
  blackAssessment: HolisticPlayerAssessment;
  phases: HolisticPhaseReview[];
  decisiveMoments: HolisticDecisiveMoment[];
  moveNotes: HolisticMoveNote[];
  references: {
    openingNote?: string;
    techniques: HolisticTechniqueItem[];
    historicalGames: HolisticHistoricalGameItem[];
  };
  studyPlan: HolisticStudyPlanItem[];
}

export interface SharedHolisticAiReport extends HolisticAiReport {
  meta: {
    model: string;
    provider: string;
    tone: CoachTone;
    coverageMode: HolisticCoverageMode;
    locale: 'pt-BR' | 'en';
    reviewDepth: number;
    createdAt: string;
  };
}

export interface HolisticFollowUpItem {
  id: string;
  question: string;
  ply?: number;
  moveLabel?: string;
  verifiedCandidate?: {
    san: string;
    evalText: string;
    lineSan: string[];
  };
  aiText: string;
  aiModel: string;
  createdAt: string;
}

export interface HolisticProgressEvent {
  stage: 'main' | 'batch';
  done: number;
  total: number;
}

const VALID_PHASES = new Set<GamePhase>(['opening', 'middlegame', 'endgame']);
const VALID_DECISIVE_TYPES = new Set<DecisiveMomentType>([
  'opening_deviation',
  'turning_point',
  'decisive_blunder',
  'missed_win',
  'brilliant_moment',
  'endgame_collapse',
]);
const VALID_FOCUS_AREAS = new Set<HolisticStudyPlanItem['focusArea']>([
  'opening',
  'middlegame',
  'endgame',
  'tactics',
  'calculation',
]);

/**
 * Builds the grounded system and user prompts for a holistic whole-game AI review.
 */
export function buildHolisticGamePrompt(
  digest: HolisticGameDigest,
  matchedRefs: MatchedGameReferences,
  options: { locale: 'pt-BR' | 'en'; tone: CoachTone },
): { system: string; user: string } {
  const { locale, tone } = options;
  const toneDesc =
    locale === 'pt-BR'
      ? tone === 'casual'
        ? 'descontraído, encorajador e direto'
        : 'didático, claro e estruturado como um treinador experiente'
      : tone === 'casual'
        ? 'friendly, encouraging, and direct'
        : 'didactic, clear, and structured like an experienced coach';

  const notableMoves = digest.moves
    .filter((m) => m.isNotable)
    .map((m) => `${m.ply}:${m.label}`);

  const system =
    locale === 'pt-BR'
      ? `Você é um Mestre e Treinador de Xadrez ${toneDesc}.
Sua tarefa é fazer uma REVISÃO HOLÍSTICA DA PARTIDA INTEIRA em português do Brasil, conectando abertura, meio-jogo, final, pontos de virada e referências educativas.
REGRAS RÍGIDAS:
1. Use EXCLUSIVAMENTE as avaliações, melhores lances, categorias e fases fornecidos pelo Stockfish no prompt. Nunca altere uma classificação nem invente lances que não foram fornecidos.
2. Em "moveNotes", comente TODOS os lances listados em NOTABLE_PLIES_TO_COMMENT, explicando cada lance DENTRO do contexto da partida inteira (ex.: relação com erros anteriores, segurança do rei, desvio da abertura ou impacto no final).
3. Em "references.techniques" e "references.historicalGames", priorize usar os itens fornecidos em CURATED_VERIFIED_REFERENCES preservando exatamente seus campos "id". Se quiser adicionar algum conceito ou partida histórica extra, OMITA o campo "id".
4. Não invente anos, torneios ou placares incertos para partidas extras.
5. Responda APENAS com JSON válido (sem texto antes/depois) seguindo exatamente o esquema abaixo:
{
  "headline": "string curta de impacto",
  "characterTags": ["até 4 tags curtas"],
  "executiveSummary": "2 a 4 frases narrando o arco completo da partida",
  "whiteAssessment": { "summary": "...", "strength": "...", "weakness": "..." },
  "blackAssessment": { "summary": "...", "strength": "...", "weakness": "..." },
  "phases": [{ "phase": "opening|middlegame|endgame", "verdict": "curto", "narrative": "...", "keyLesson": "..." }],
  "decisiveMoments": [{ "ply": 1, "type": "opening_deviation|turning_point|decisive_blunder|missed_win|brilliant_moment|endgame_collapse", "title": "...", "impact": "...", "betterIdea": "..." }],
  "moveNotes": [{ "ply": 1, "contextNote": "análise contextual do lance", "connectionToGame": "como conecta com o restante da partida" }],
  "references": {
    "openingNote": "análise da abertura e desvio ocorrido",
    "techniques": [{ "id": "opcional_se_curado", "name": "...", "explanation": "...", "relatedPlies": [1] }],
    "historicalGames": [{ "id": "opcional_se_curado", "title": "...", "meta": "...", "connection": "...", "takeaway": "..." }]
  },
  "studyPlan": [{ "title": "...", "reason": "...", "focusArea": "opening|middlegame|endgame|tactics|calculation" }]
}`
      : `You are a Chess Master and Coach with a ${toneDesc} tone.
Produce a HOLISTIC FULL-GAME REVIEW in English connecting opening, middlegame, endgame, turning points, and educational references.
STRICT RULES:
1. Rely EXCLUSIVELY on the Stockfish evaluations, best moves, categories, and phase metrics provided. Never override classifications or fabricate engine lines.
2. In "moveNotes", cover ALL plies listed in NOTABLE_PLIES_TO_COMMENT, framing each move inside the arc of the whole game (prior mistakes, king safety, opening deviation, or endgame impact).
3. In "references.techniques" and "references.historicalGames", prioritize items from CURATED_VERIFIED_REFERENCES keeping their exact "id". For any extra suggestion NOT in the curated list, OMIT the "id" field.
4. Never fabricate years, events, or results for unverified historical games.
5. Reply ONLY with valid JSON matching this schema:
{
  "headline": "short impactful headline",
  "characterTags": ["up to 4 short tags"],
  "executiveSummary": "2-4 sentences summarizing the full game arc",
  "whiteAssessment": { "summary": "...", "strength": "...", "weakness": "..." },
  "blackAssessment": { "summary": "...", "strength": "...", "weakness": "..." },
  "phases": [{ "phase": "opening|middlegame|endgame", "verdict": "short", "narrative": "...", "keyLesson": "..." }],
  "decisiveMoments": [{ "ply": 1, "type": "opening_deviation|turning_point|decisive_blunder|missed_win|brilliant_moment|endgame_collapse", "title": "...", "impact": "...", "betterIdea": "..." }],
  "moveNotes": [{ "ply": 1, "contextNote": "contextual commentary", "connectionToGame": "how it links to the rest of the game" }],
  "references": {
    "openingNote": "how the opening and deviation shaped the game",
    "techniques": [{ "id": "optional_if_curated", "name": "...", "explanation": "...", "relatedPlies": [1] }],
    "historicalGames": [{ "id": "optional_if_curated", "title": "...", "meta": "...", "connection": "...", "takeaway": "..." }]
  },
  "studyPlan": [{ "title": "...", "reason": "...", "focusArea": "opening|middlegame|endgame|tactics|calculation" }]
}`;

  const digestBlock = formatHolisticDigestForPrompt(digest, locale, {
    includeAllMoves: true,
    maxMovesChars: 16000,
  });
  const refsBlock = formatReferencesForPrompt(matchedRefs, locale);

  const user = [
    digestBlock,
    '',
    `NOTABLE_PLIES_TO_COMMENT: ${notableMoves.length > 0 ? notableMoves.join(', ') : 'none'}`,
    '',
    refsBlock,
  ].join('\n');

  return { system, user };
}

function escapeControlCharsInsideJsonStrings(input: string): string {
  let out = '';
  let inString = false;
  let escaped = false;
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]!;
    if (inString) {
      if (escaped) {
        out += ch;
        escaped = false;
      } else if (ch === '\\') {
        out += ch;
        escaped = true;
      } else if (ch === '"') {
        out += ch;
        inString = false;
      } else if (ch === '\n') {
        out += '\\n';
      } else if (ch === '\r') {
        out += '\\r';
      } else if (ch === '\t') {
        out += '\\t';
      } else {
        out += ch;
      }
    } else {
      if (ch === '"') {
        inString = true;
      }
      out += ch;
    }
  }
  return out;
}

function closeTruncatedJson(input: string): string {
  let inString = false;
  let escaped = false;
  const stack: Array<'}' | ']'> = [];
  for (let i = 0; i < input.length; i += 1) {
    const ch = input[i]!;
    if (inString) {
      if (escaped) {
        escaped = false;
      } else if (ch === '\\') {
        escaped = true;
      } else if (ch === '"') {
        inString = false;
      }
      continue;
    }
    if (ch === '"') {
      inString = true;
    } else if (ch === '{') {
      stack.push('}');
    } else if (ch === '[') {
      stack.push(']');
    } else if ((ch === '}' || ch === ']') && stack[stack.length - 1] === ch) {
      stack.pop();
    }
  }
  let repaired = input;
  if (inString) {
    repaired += '"';
  }
  repaired = repaired.replace(/,\s*$/, '');
  while (stack.length > 0) {
    repaired = repaired.replace(/,\s*$/, '');
    repaired += stack.pop();
  }
  return repaired;
}

function extractJsonObject(raw: string): Record<string, unknown> | null {
  const cleaned = raw.replace(/^\uFEFF/, '').trim();
  const fencedClosed = cleaned.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const fencedOpen = !fencedClosed ? cleaned.match(/```(?:json)?\s*([\s\S]*)$/i) : null;
  const candidate = (fencedClosed?.[1] ?? fencedOpen?.[1] ?? cleaned).trim();

  const tryParse = (text: string): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(text) as unknown;
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(candidate);
  if (direct) return direct;

  const firstBrace = candidate.indexOf('{');
  const sliced = firstBrace >= 0 ? candidate.slice(firstBrace) : candidate;
  const lastBrace = sliced.lastIndexOf('}');
  if (lastBrace > 0) {
    const exactSpan = tryParse(sliced.slice(0, lastBrace + 1));
    if (exactSpan) return exactSpan;
  }

  // Repair common LLM JSON glitches: unescaped newlines, trailing commas, or truncated closing braces.
  const normalized = escapeControlCharsInsideJsonStrings(
    (lastBrace > 0 ? sliced.slice(0, lastBrace + 1) : sliced).replace(/,\s*([}\]])/g, '$1'),
  );
  const repairedSpan = tryParse(normalized);
  if (repairedSpan) return repairedSpan;

  const closedFull = closeTruncatedJson(
    escapeControlCharsInsideJsonStrings(sliced).replace(/,\s*([}\]])/g, '$1'),
  );
  return tryParse(closedFull);
}

function looksLikeRawJson(text: string): boolean {
  const t = text.trim();
  return (
    t.startsWith('{') ||
    t.startsWith('[') ||
    t.startsWith('```json') ||
    /"(mainLine|executiveSummary|whitePlans|blackPlans|overview)"\s*:/.test(t)
  );
}

function extractJsonStringField(raw: string, field: string): string | null {
  const regex = new RegExp(`"${field}"\\s*:\\s*"((?:\\\\.|[^"\\\\])*)"`);
  const match = raw.match(regex);
  if (!match?.[1]) return null;
  try {
    return JSON.parse(`"${match[1]}"`) as string;
  } catch {
    return match[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').trim();
  }
}

function asNonEmptyString(val: unknown, fallback = ''): string {
  return typeof val === 'string' && val.trim().length > 0 ? val.trim() : fallback;
}

function asValidPly(val: unknown, totalPlies: number): number | null {
  const num = typeof val === 'number' ? val : Number(val);
  if (!Number.isFinite(num)) return null;
  const rounded = Math.round(num);
  if (rounded < 1 || rounded > totalPlies) return null;
  return rounded;
}

function buildFallbackCuratedReferences(
  matchedRefs: MatchedGameReferences,
  locale: 'pt-BR' | 'en',
): HolisticAiReport['references'] {
  return {
    openingNote: matchedRefs.openingPlan
      ? locale === 'pt-BR'
        ? `${matchedRefs.openingPlan.familyNamePt}: ${matchedRefs.openingPlan.whitePlanPt}`
        : `${matchedRefs.openingPlan.familyNameEn}: ${matchedRefs.openingPlan.whitePlanEn}`
      : undefined,
    techniques: matchedRefs.techniques.map((t) => ({
      id: t.ref.id,
      name: locale === 'pt-BR' ? t.ref.namePt : t.ref.nameEn,
      explanation: locale === 'pt-BR' ? t.ref.summaryPt : t.ref.summaryEn,
      relatedPlies: t.relatedPlies,
      source: 'curated' as const,
    })),
    historicalGames: matchedRefs.historicalGames.map((g) => ({
      id: g.id,
      title: `${g.white} vs ${g.black}`,
      meta: `${g.year} · ${g.event} · ${g.eco} ${g.openingName} (${g.result})`,
      connection: locale === 'pt-BR' ? g.connectionPt : g.connectionEn,
      takeaway: locale === 'pt-BR' ? g.lessonPt : g.lessonEn,
      source: 'curated' as const,
    })),
  };
}

/**
 * Safely parses and normalizes a raw holistic AI JSON response, enforcing valid ply ranges
 * and distinguishing curated verified references from AI-suggested extras.
 */
export function parseHolisticAiReport(
  rawText: string,
  digest: HolisticGameDigest,
  matchedRefs: MatchedGameReferences,
  locale: 'pt-BR' | 'en',
): HolisticAiReport {
  const curatedFallback = buildFallbackCuratedReferences(matchedRefs, locale);
  const parsed = extractJsonObject(rawText);

  if (!parsed) {
    const safeSummary = looksLikeRawJson(rawText)
      ? (extractJsonStringField(rawText, 'executiveSummary') ??
          (locale === 'pt-BR'
            ? 'A resposta da IA veio em JSON incompleto. Tente regerar (ou reduza o esforço de raciocínio / troque o modelo).'
            : 'The AI response returned incomplete JSON. Try regenerating (or lower reasoning effort / switch models).'))
      : rawText.trim();
    return {
      headline:
        (looksLikeRawJson(rawText) ? extractJsonStringField(rawText, 'headline') : null) ??
        (locale === 'pt-BR'
          ? 'Resumo holístico da partida'
          : 'Holistic Game Review'),
      characterTags: [],
      executiveSummary: safeSummary,
      whiteAssessment: {
        summary: `${digest.whiteName}: ${digest.accuracyWhite}%`,
        strength: '',
        weakness: '',
      },
      blackAssessment: {
        summary: `${digest.blackName}: ${digest.accuracyBlack}%`,
        strength: '',
        weakness: '',
      },
      phases: [],
      decisiveMoments: [],
      moveNotes: [],
      references: curatedFallback,
      studyPlan: [],
    };
  }

  const readAssessment = (raw: unknown, fallbackName: string, acc: number): HolisticPlayerAssessment => {
    const obj = (raw && typeof raw === 'object' ? raw : {}) as Record<string, unknown>;
    return {
      summary: asNonEmptyString(obj.summary, `${fallbackName}: ${acc}%`),
      strength: asNonEmptyString(obj.strength),
      weakness: asNonEmptyString(obj.weakness),
    };
  };

  const phasesRaw = Array.isArray(parsed.phases) ? parsed.phases : [];
  const presentPhases = new Set(digest.phases.map((p) => p.phase));
  const phases: HolisticPhaseReview[] = [];
  for (const item of phasesRaw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const phase = obj.phase as GamePhase;
    if (!VALID_PHASES.has(phase) || !presentPhases.has(phase)) continue;
    if (phases.some((p) => p.phase === phase)) continue;
    phases.push({
      phase,
      verdict: asNonEmptyString(obj.verdict),
      narrative: asNonEmptyString(obj.narrative),
      keyLesson: asNonEmptyString(obj.keyLesson),
    });
  }

  const momentsRaw = Array.isArray(parsed.decisiveMoments) ? parsed.decisiveMoments : [];
  const decisiveMoments: HolisticDecisiveMoment[] = [];
  const seenMomentPlies = new Set<number>();
  for (const item of momentsRaw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const ply = asValidPly(obj.ply, digest.totalPlies);
    if (!ply || seenMomentPlies.has(ply)) continue;
    seenMomentPlies.add(ply);
    const typeRaw = obj.type as DecisiveMomentType;
    decisiveMoments.push({
      ply,
      type: VALID_DECISIVE_TYPES.has(typeRaw) ? typeRaw : 'turning_point',
      title: asNonEmptyString(obj.title),
      impact: asNonEmptyString(obj.impact),
      betterIdea: asNonEmptyString(obj.betterIdea) || undefined,
    });
  }
  decisiveMoments.sort((a, b) => a.ply - b.ply);

  const notesRaw = Array.isArray(parsed.moveNotes) ? parsed.moveNotes : [];
  const moveNotes: HolisticMoveNote[] = [];
  const seenNotePlies = new Set<number>();
  for (const item of notesRaw) {
    if (!item || typeof item !== 'object') continue;
    const obj = item as Record<string, unknown>;
    const ply = asValidPly(obj.ply, digest.totalPlies);
    const contextNote = asNonEmptyString(obj.contextNote);
    if (!ply || !contextNote || seenNotePlies.has(ply)) continue;
    seenNotePlies.add(ply);
    moveNotes.push({
      ply,
      contextNote,
      connectionToGame: asNonEmptyString(obj.connectionToGame) || undefined,
    });
  }
  moveNotes.sort((a, b) => a.ply - b.ply);

  // Merge references: trust curated IDs and label everything else clearly as 'ai'
  const rawRefs = (
    parsed.references && typeof parsed.references === 'object' ? parsed.references : {}
  ) as Record<string, unknown>;
  const curatedTechMap = new Map(matchedRefs.techniques.map((t) => [t.ref.id, t]));
  const curatedGameMap = new Map(matchedRefs.historicalGames.map((g) => [g.id, g]));

  const techniques: HolisticTechniqueItem[] = [];
  const includedTechIds = new Set<string>();
  if (Array.isArray(rawRefs.techniques)) {
    for (const item of rawRefs.techniques) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const id = asNonEmptyString(obj.id) || undefined;
      const curated = id ? curatedTechMap.get(id) : undefined;
      const relatedPlies = Array.isArray(obj.relatedPlies)
        ? obj.relatedPlies
            .map((p) => asValidPly(p, digest.totalPlies))
            .filter((p): p is number => p !== null)
            .slice(0, 6)
        : (curated?.relatedPlies ?? []);

      if (curated) {
        if (includedTechIds.has(curated.ref.id)) continue;
        includedTechIds.add(curated.ref.id);
        techniques.push({
          id: curated.ref.id,
          name: locale === 'pt-BR' ? curated.ref.namePt : curated.ref.nameEn,
          explanation: asNonEmptyString(
            obj.explanation,
            locale === 'pt-BR' ? curated.ref.summaryPt : curated.ref.summaryEn,
          ),
          relatedPlies: relatedPlies.length > 0 ? relatedPlies : curated.relatedPlies,
          source: 'curated',
        });
      } else {
        const name = asNonEmptyString(obj.name);
        const explanation = asNonEmptyString(obj.explanation);
        if (!name || !explanation) continue;
        techniques.push({
          name,
          explanation,
          relatedPlies,
          source: 'ai',
        });
      }
    }
  }
  for (const fallbackTech of curatedFallback.techniques) {
    if (fallbackTech.id && !includedTechIds.has(fallbackTech.id)) {
      techniques.push(fallbackTech);
    }
  }

  const historicalGames: HolisticHistoricalGameItem[] = [];
  const includedGameIds = new Set<string>();
  if (Array.isArray(rawRefs.historicalGames)) {
    for (const item of rawRefs.historicalGames) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const id = asNonEmptyString(obj.id) || undefined;
      const curated = id ? curatedGameMap.get(id) : undefined;
      if (curated) {
        if (includedGameIds.has(curated.id)) continue;
        includedGameIds.add(curated.id);
        historicalGames.push({
          id: curated.id,
          title: `${curated.white} vs ${curated.black}`,
          meta: `${curated.year} · ${curated.event} · ${curated.eco} ${curated.openingName} (${curated.result})`,
          connection: asNonEmptyString(
            obj.connection,
            locale === 'pt-BR' ? curated.connectionPt : curated.connectionEn,
          ),
          takeaway: asNonEmptyString(
            obj.takeaway,
            locale === 'pt-BR' ? curated.lessonPt : curated.lessonEn,
          ),
          source: 'curated',
        });
      } else {
        const title = asNonEmptyString(obj.title);
        const connection = asNonEmptyString(obj.connection);
        if (!title || !connection) continue;
        historicalGames.push({
          title,
          meta: asNonEmptyString(obj.meta),
          connection,
          takeaway: asNonEmptyString(obj.takeaway),
          source: 'ai',
        });
      }
    }
  }
  for (const fallbackGame of curatedFallback.historicalGames) {
    if (fallbackGame.id && !includedGameIds.has(fallbackGame.id)) {
      historicalGames.push(fallbackGame);
    }
  }

  const studyPlan: HolisticStudyPlanItem[] = [];
  if (Array.isArray(parsed.studyPlan)) {
    for (const item of parsed.studyPlan.slice(0, 4)) {
      if (!item || typeof item !== 'object') continue;
      const obj = item as Record<string, unknown>;
      const title = asNonEmptyString(obj.title);
      const reason = asNonEmptyString(obj.reason);
      if (!title || !reason) continue;
      const focusRaw = obj.focusArea as HolisticStudyPlanItem['focusArea'];
      studyPlan.push({
        title,
        reason,
        focusArea: VALID_FOCUS_AREAS.has(focusRaw) ? focusRaw : 'tactics',
      });
    }
  }

  const characterTags = Array.isArray(parsed.characterTags)
    ? parsed.characterTags
        .map((t) => asNonEmptyString(t))
        .filter(Boolean)
        .slice(0, 5)
    : [];

  return {
    headline: asNonEmptyString(
      parsed.headline,
      locale === 'pt-BR' ? 'Revisão holística da partida' : 'Holistic Game Review',
    ),
    characterTags,
    executiveSummary: asNonEmptyString(parsed.executiveSummary),
    whiteAssessment: readAssessment(parsed.whiteAssessment, digest.whiteName, digest.accuracyWhite),
    blackAssessment: readAssessment(parsed.blackAssessment, digest.blackName, digest.accuracyBlack),
    phases,
    decisiveMoments,
    moveNotes,
    references: {
      openingNote: asNonEmptyString(rawRefs.openingNote) || curatedFallback.openingNote,
      techniques: techniques.slice(0, 8),
      historicalGames: historicalGames.slice(0, 5),
    },
    studyPlan,
  };
}

/**
 * Generates a full holistic AI review. In `'full'` coverage mode, follows the main synthesis
 * with batched contextual notes covering every remaining move in the game.
 */
export async function generateHolisticGameReview(
  digest: HolisticGameDigest,
  matchedRefs: MatchedGameReferences,
  config: AiCoachConfig,
  options: {
    locale: 'pt-BR' | 'en';
    coverageMode: HolisticCoverageMode;
    onProgress?: (progress: HolisticProgressEvent) => void;
    signal?: AbortSignal;
  },
): Promise<{ report: HolisticAiReport; model: string; provider: AiProvider }> {
  const { locale, coverageMode, onProgress, signal } = options;
  const { system, user } = buildHolisticGamePrompt(digest, matchedRefs, {
    locale,
    tone: config.tone,
  });

  onProgress?.({ stage: 'main', done: 0, total: 1 });
  const mainResult = await callAiProvider(
    {
      system,
      user,
      engineEval: digest.result,
      maxTokens: 4096,
      temperature: 0.3,
      responseFormat: 'json',
      signal,
    },
    config,
  );

  const report = parseHolisticAiReport(mainResult.text, digest, matchedRefs, locale);
  onProgress?.({ stage: 'main', done: 1, total: 1 });

  if (coverageMode === 'full' && !signal?.aborted) {
    const existingPlies = new Set(report.moveNotes.map((n) => n.ply));
    const missingMoves = digest.moves.filter((m) => !existingPlies.has(m.ply));
    const batchSize = 20;
    const totalBatches = Math.ceil(missingMoves.length / batchSize);

    for (let i = 0; i < totalBatches; i += 1) {
      if (signal?.aborted) break;
      const chunk = missingMoves.slice(i * batchSize, (i + 1) * batchSize);
      onProgress?.({ stage: 'batch', done: i, total: totalBatches });

      const batchSystem =
        locale === 'pt-BR'
          ? `Você é um Coach de Xadrez. Com base no resumo geral da partida, escreva uma nota curta e contextual (1 frase) para cada lance solicitado, conectando-o à fase e ao plano do jogo. Responda APENAS em JSON: { "moveNotes": [{ "ply": 1, "contextNote": "...", "connectionToGame": "..." }] }`
          : `You are a Chess Coach. Using the game summary, write a short contextual note (1 sentence) for each requested move connecting it to the phase and game plan. Reply ONLY in JSON: { "moveNotes": [{ "ply": 1, "contextNote": "...", "connectionToGame": "..." }] }`;

      const chunkLines = chunk
        .map(
          (m) =>
            `p${m.ply} ${m.label} [${m.phase}/${m.category}] ${m.evalBefore}->${m.evalAfter}${m.bestMoveSan ? ` best=${m.bestMoveSan}` : ''}`,
        )
        .join('\n');

      const batchUser = [
        `HEADLINE: ${report.headline}`,
        `SUMMARY: ${report.executiveSummary}`,
        digest.opening ? `OPENING: ${digest.opening.eco} ${digest.opening.name}` : '',
        `ENDGAME_TYPE: ${digest.endgameType}`,
        '',
        'MOVES_TO_COMMENT:',
        chunkLines,
      ]
        .filter(Boolean)
        .join('\n');

      const batchRes = await callAiProvider(
        {
          system: batchSystem,
          user: batchUser,
          engineEval: digest.result,
          maxTokens: 2048,
          temperature: 0.25,
          responseFormat: 'json',
          signal,
        },
        config,
      );

      const batchJson = extractJsonObject(batchRes.text);
      const batchNotes = Array.isArray(batchJson?.moveNotes) ? batchJson.moveNotes : [];
      for (const item of batchNotes) {
        if (!item || typeof item !== 'object') continue;
        const obj = item as Record<string, unknown>;
        const ply = asValidPly(obj.ply, digest.totalPlies);
        const contextNote = asNonEmptyString(obj.contextNote);
        if (!ply || !contextNote || existingPlies.has(ply)) continue;
        existingPlies.add(ply);
        report.moveNotes.push({
          ply,
          contextNote,
          connectionToGame: asNonEmptyString(obj.connectionToGame) || undefined,
        });
      }
      onProgress?.({ stage: 'batch', done: i + 1, total: totalBatches });
    }

    report.moveNotes.sort((a, b) => a.ply - b.ply);
  }

  return {
    report,
    model: mainResult.model,
    provider: mainResult.provider,
  };
}

/**
 * Explains a single move or answers a free-form question using the WHOLE game digest
 * and optional generated holistic summary as context (plus Stockfish candidate verification).
 */
export async function explainMoveInGameContext(
  params: {
    digest: HolisticGameDigest;
    targetMove?: CompactMoveDigest | null;
    reportSummary?: string;
    locale: 'pt-BR' | 'en';
    tone: CoachTone;
    question?: string;
    candidateVerification?: {
      candidateSan: string;
      candidateEval: string;
      candidateLineSan: string[];
    };
  },
  config: AiCoachConfig,
  signal?: AbortSignal,
): Promise<AiExplanationResult> {
  const { digest, targetMove, reportSummary, locale, tone, question, candidateVerification } = params;

  const system =
    locale === 'pt-BR'
      ? `Você é um Coach de Xadrez ${tone === 'casual' ? 'descontraído e claro' : 'didático e objetivo'}. Responda considerando TODO o contexto da partida (abertura, meio-jogo, final e pontos decisivos). Use apenas os dados do Stockfish fornecidos e nunca invente variantes. Responda em 2 a 4 frases diretas.`
      : `You are a ${tone === 'casual' ? 'friendly, clear' : 'didactic, concise'} Chess Coach. Answer using the ENTIRE game context (opening, middlegame, endgame, and decisive moments). Rely only on the provided Stockfish data and never fabricate lines. Reply in 2 to 4 concise sentences.`;

  const lines: string[] = [
    formatHolisticDigestForPrompt(digest, locale, { includeAllMoves: true, maxMovesChars: 9000 }),
  ];

  if (reportSummary) {
    lines.push('', `HOLISTIC_SUMMARY: ${reportSummary}`);
  }
  if (targetMove) {
    lines.push(
      '',
      `FOCUS_MOVE: ply=${targetMove.ply} ${targetMove.label} [${targetMove.phase}/${targetMove.category}] eval ${targetMove.evalBefore}->${targetMove.evalAfter} (winLoss=${targetMove.winLoss}%) best=${targetMove.bestMoveSan ?? '—'} pv=${targetMove.pvSan.join(' ') || '—'} facts=${targetMove.tacticalFacts.join(',') || 'none'}`,
    );
  }
  if (candidateVerification) {
    lines.push(
      `USER_CANDIDATE_VERIFIED_BY_STOCKFISH: ${candidateVerification.candidateSan} -> eval ${candidateVerification.candidateEval}, line: ${candidateVerification.candidateLineSan.join(' ') || '—'}`,
    );
  }
  if (question) {
    lines.push(`USER_QUESTION: ${question}`);
  }

  return callAiProvider(
    {
      system,
      user: lines.join('\n'),
      engineEval: targetMove?.evalAfter ?? digest.result,
      maxTokens: 700,
      temperature: 0.3,
      responseFormat: 'text',
      signal,
    },
    config,
  );
}

/**
 * Exports a holistic AI report as readable Markdown for sharing or study notes.
 */
export function formatHolisticReportAsMarkdown(
  report: HolisticAiReport,
  digest: HolisticGameDigest,
  locale: 'pt-BR' | 'en',
): string {
  const isPt = locale === 'pt-BR';
  const lines: string[] = [
    `# ${report.headline}`,
    `**${digest.whiteName} vs ${digest.blackName}** · ${digest.result} · Stockfish D${digest.depth}`,
    '',
    report.executiveSummary,
  ];

  if (report.phases.length > 0) {
    lines.push('', isPt ? '## Diagnóstico por Fase' : '## Phase Breakdown');
    for (const p of report.phases) {
      lines.push(`### ${p.phase.toUpperCase()} — ${p.verdict}`, p.narrative);
      if (p.keyLesson) lines.push(`- *${p.keyLesson}*`);
    }
  }

  if (report.decisiveMoments.length > 0) {
    lines.push('', isPt ? '## Momentos Decisivos' : '## Decisive Moments');
    for (const dm of report.decisiveMoments) {
      const m = digest.moves.find((entry) => entry.ply === dm.ply);
      lines.push(`- **${m?.label ?? `Ply ${dm.ply}`}** — ${dm.title}: ${dm.impact}`);
    }
  }

  if (report.references.historicalGames.length > 0) {
    lines.push('', isPt ? '## Partidas Históricas de Referência' : '## Historical Reference Games');
    for (const g of report.references.historicalGames) {
      const tag = g.source === 'curated' ? (isPt ? 'Verificada' : 'Verified') : 'AI';
      lines.push(`- **${g.title}** (${g.meta}) [${tag}] — ${g.connection}`);
    }
  }

  if (report.studyPlan.length > 0) {
    lines.push('', isPt ? '## Plano de Estudo' : '## Study Plan');
    for (const s of report.studyPlan) {
      lines.push(`- **${s.title}**: ${s.reason}`);
    }
  }

  return lines.join('\n');
}

// ---------------------------------------------------------------------------
// Interactive Study Lab (AI-Generated Lessons & Live Position Coaching)
// ---------------------------------------------------------------------------

export interface GenerateStudyLessonParams {
  topic: string;
  perspective: StudyPerspective;
  length: StudyLength;
  startingFen?: string;
  moveHistorySan?: string[];
  gameContextSummary?: string;
  locale: 'pt-BR' | 'en';
  tone: CoachTone;
}

/**
 * Builds a grounded prompt asking the AI for a structured interactive chess study lesson.
 * All moves are requested strictly in standard English SAN so `chess.js` can validate them reliably.
 */
export function buildStudyLessonPrompt(params: GenerateStudyLessonParams): {
  system: string;
  user: string;
} {
  const {
    topic,
    perspective,
    length,
    startingFen = INITIAL_FEN,
    moveHistorySan,
    gameContextSummary,
    locale,
    tone,
  } = params;
  const maxMainMoves = length === 'deep' ? 12 : 8;
  const minMainMoves = length === 'deep' ? 8 : 6;
  const perspLabel =
    perspective === 'w' ? 'White' : perspective === 'b' ? 'Black' : 'both White and Black';

  const system =
    locale === 'pt-BR'
      ? `Você é um Mestre e Professor de Xadrez ${tone === 'casual' ? 'didático e descontraído' : 'claro e estruturado'}.
Crie uma LIÇÃO INTERATIVA DE ESTUDO em JSON válido para ser reproduzida em um tabuleiro real de xadrez.
REGRAS CRÍTICAS:
1. TODOS os lances em "san" e "continuationSan" devem estar em notação SAN INGLESA padrão (K, Q, R, B, N, O-O, O-O-O), 100% LEGAIS a partir de "startingFen", sem número de lance.
2. Toda a prosa ("title", "overview", "comment", "whiteIdea", "blackIdea", "threat", "whitePlans", "blackPlans", "commonMistakes", "suggestedQuestions") deve estar em português do Brasil.
3. Em "mainLine", gere de ${minMainMoves} a ${maxMainMoves} meios-lances (plies) coerentes e reais, incluindo alternativas importantes ("alternatives") quando houver escolhas relevantes para Brancas ou Pretas.
4. Destaque planos e possibilidades para AMBOS os lados com foco especial em ${perspLabel}.
5. Responda APENAS com JSON válido seguindo o esquema:
{
  "title": "título curto",
  "overview": "2 a 3 frases sobre a ideia do tema/abertura",
  "startingFen": "${startingFen}",
  "whitePlans": ["até 3 planos práticos das Brancas"],
  "blackPlans": ["até 3 planos práticos das Pretas"],
  "commonMistakes": [{ "san": "Nf3", "moveLabel": "2. Nf3", "whyBad": "...", "betterSan": "Bf4" }],
  "mainLine": [
    {
      "san": "d4",
      "comment": "explicação clara do lance",
      "whiteIdea": "opcional",
      "blackIdea": "opcional",
      "threat": "opcional",
      "alternatives": [
        { "label": "ex.: 2...c5 (ativa)", "comment": "por que esta alternativa importa", "san": "c5", "continuationSan": ["e3", "Nc6"] }
      ]
    }
  ],
  "suggestedQuestions": ["3 perguntas boas para o aluno continuar estudando"]
}`
      : `You are a ${tone === 'casual' ? 'friendly, didactic' : 'clear, structured'} Chess Master and Coach.
Create an INTERACTIVE STUDY LESSON in valid JSON to be replayed on a live chess board.
CRITICAL RULES:
1. ALL moves in "san" and "continuationSan" must be strictly legal standard English SAN (K, Q, R, B, N, O-O, O-O-O) starting from "startingFen", with no move numbers.
2. Write all explanations in English.
3. Include ${minMainMoves} to ${maxMainMoves} plies in "mainLine", plus relevant "alternatives" showing key responses for both sides.
4. Cover plans and options for BOTH sides with extra focus on ${perspLabel}.
5. Reply ONLY with valid JSON matching:
{
  "title": "short title",
  "overview": "2-3 sentences summarizing the concept/opening",
  "startingFen": "${startingFen}",
  "whitePlans": ["up to 3 practical plans for White"],
  "blackPlans": ["up to 3 practical plans for Black"],
  "commonMistakes": [{ "san": "e3", "moveLabel": "2. e3", "whyBad": "...", "betterSan": "Bf4" }],
  "mainLine": [
    {
      "san": "d4",
      "comment": "clear explanation",
      "whiteIdea": "optional",
      "blackIdea": "optional",
      "threat": "optional",
      "alternatives": [
        { "label": "e.g. 2...c5 (active)", "comment": "why this branch matters", "san": "c5", "continuationSan": ["e3", "Nc6"] }
      ]
    }
  ],
  "suggestedQuestions": ["3 helpful follow-up questions"]
}`;

  const userLines = [
    `TOPIC: ${topic}`,
    `PERSPECTIVE: ${perspLabel}`,
    `LENGTH: ${length}`,
    `STARTING_FEN: ${startingFen}`,
  ];
  if (moveHistorySan && moveHistorySan.length > 0) {
    userLines.push(`PLAYED_SO_FAR: ${moveHistorySan.join(' ')}`);
  }
  if (gameContextSummary) {
    userLines.push(`GAME_CONTEXT: ${gameContextSummary}`);
  }

  return { system, user: userLines.join('\n') };
}

/**
 * Generates an interactive AI study lesson and validates every single move and variation
 * strictly through `chess.js` so illegal moves can never break the study board.
 */
export async function generateStudyLessonWithAi(
  params: GenerateStudyLessonParams,
  config: AiCoachConfig,
  signal?: AbortSignal,
): Promise<{ lesson: StudyLesson; model: string; provider: AiProvider }> {
  const { system, user } = buildStudyLessonPrompt(params);
  const result = await callAiProvider(
    {
      system,
      user,
      engineEval: '*',
      maxTokens: params.length === 'deep' ? 6144 : 4096,
      temperature: 0.3,
      responseFormat: 'json',
      signal,
    },
    config,
  );

  const parsed = extractJsonObject(result.text);
  const fallbackFen = params.startingFen ?? INITIAL_FEN;
  if (!parsed) {
    if (looksLikeRawJson(result.text)) {
      const recoveredOverview = extractJsonStringField(result.text, 'overview');
      const recoveredTitle = extractJsonStringField(result.text, 'title');
      if (!recoveredOverview) {
        throw new Error(
          params.locale === 'pt-BR'
            ? 'A resposta da IA veio em JSON inválido ou cortado. Tente gerar novamente.'
            : 'AI returned invalid or truncated JSON. Please try generating again.',
        );
      }
      const lesson = validateStudyLesson(
        {
          id: `ai-study-${Date.now()}`,
          source: 'ai',
          title: recoveredTitle ?? params.topic,
          topic: params.topic,
          perspective: params.perspective,
          startingFen: fallbackFen,
          overview: recoveredOverview,
          mainLine: [],
        },
        fallbackFen,
      );
      return { lesson, model: result.model, provider: result.provider };
    }
    const lesson = validateStudyLesson(
      {
        id: `ai-study-${Date.now()}`,
        source: 'ai',
        title: params.topic,
        topic: params.topic,
        perspective: params.perspective,
        startingFen: fallbackFen,
        overview: result.text.trim(),
        mainLine: [],
      },
      fallbackFen,
    );
    return { lesson, model: result.model, provider: result.provider };
  }

  const rawInput: RawStudyLessonInput = {
    id: `ai-study-${Date.now()}`,
    source: 'ai',
    title: asNonEmptyString(parsed.title, params.topic),
    topic: params.topic,
    perspective: params.perspective,
    startingFen: asNonEmptyString(parsed.startingFen, fallbackFen),
    overview: asNonEmptyString(parsed.overview),
    whitePlans: Array.isArray(parsed.whitePlans)
      ? parsed.whitePlans.filter((x): x is string => typeof x === 'string')
      : [],
    blackPlans: Array.isArray(parsed.blackPlans)
      ? parsed.blackPlans.filter((x): x is string => typeof x === 'string')
      : [],
    commonMistakes: Array.isArray(parsed.commonMistakes)
      ? (parsed.commonMistakes as RawStudyLessonInput['commonMistakes'])
      : [],
    mainLine: Array.isArray(parsed.mainLine)
      ? (parsed.mainLine as RawStudyLessonInput['mainLine'])
      : [],
    suggestedQuestions: Array.isArray(parsed.suggestedQuestions)
      ? parsed.suggestedQuestions.filter((x): x is string => typeof x === 'string')
      : [],
  };

  const lesson = validateStudyLesson(rawInput, fallbackFen);
  return { lesson, model: result.model, provider: result.provider };
}

/**
 * Answers a student's question about the exact current position on the study board,
 * grounded in real FEN, played moves, and optional live Stockfish top lines.
 */
export async function askStudyPositionWithAi(
  params: {
    topic: string;
    fen: string;
    playedMovesSan: string[];
    perspective: StudyPerspective;
    question: string;
    engineLines?: Array<{ evalText: string; pvSan: string[] }>;
    locale: 'pt-BR' | 'en';
    tone: CoachTone;
  },
  config: AiCoachConfig,
  signal?: AbortSignal,
): Promise<AiExplanationResult> {
  const { topic, fen, playedMovesSan, perspective, question, engineLines, locale, tone } = params;
  const system =
    locale === 'pt-BR'
      ? `Você é um Coach de Xadrez ${tone === 'casual' ? 'didático e descontraído' : 'objetivo e claro'}. Responda à dúvida do aluno com base EXATAMENTE no FEN atual e nas linhas do Stockfish fornecidas. Explique possibilidades concretas para Brancas e Pretas em 2 a 4 frases.`
      : `You are a ${tone === 'casual' ? 'friendly, didactic' : 'clear, focused'} Chess Coach. Answer the student's question based EXACTLY on the current FEN and provided Stockfish lines. Explain concrete options for White and Black in 2 to 4 sentences.`;

  const lines: string[] = [
    `STUDY_TOPIC: ${topic}`,
    `PERSPECTIVE: ${perspective === 'w' ? 'White' : perspective === 'b' ? 'Black' : 'Both sides'}`,
    `CURRENT_FEN: ${fen}`,
    `MOVES_SO_FAR: ${playedMovesSan.length > 0 ? playedMovesSan.join(' ') : '(starting position)'}`,
  ];
  if (engineLines && engineLines.length > 0) {
    lines.push('STOCKFISH_TOP_LINES:');
    for (const l of engineLines) {
      lines.push(`- (${l.evalText}) ${l.pvSan.join(' ')}`);
    }
  }
  lines.push(`STUDENT_QUESTION: ${question}`);

  return callAiProvider(
    {
      system,
      user: lines.join('\n'),
      engineEval: engineLines?.[0]?.evalText ?? '*',
      maxTokens: 700,
      temperature: 0.3,
      responseFormat: 'text',
      signal,
    },
    config,
  );
}
