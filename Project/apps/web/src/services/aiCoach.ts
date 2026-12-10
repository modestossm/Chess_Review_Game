import { applyMove, type Square } from '@chess/chess-core';
import { formatScore, type MoveCategory, type OpeningInfo, type ReviewedMove } from '@chess/review-core';

export type AiProvider =
  | 'none'
  | 'openai'
  | 'gemini'
  | 'anthropic'
  | 'groq'
  | 'openrouter'
  | 'custom';

export type CoachTone = 'didactic' | 'casual';

export interface AiCoachConfig {
  provider: AiProvider;
  apiKey: string;
  model: string;
  baseUrl: string;
  tone: CoachTone;
}

export const DEFAULT_MODELS: Record<AiProvider, string> = {
  none: '',
  openai: 'gpt-4o-mini',
  gemini: 'gemini-2.0-flash',
  anthropic: 'claude-3-5-haiku-latest',
  groq: 'llama-3.3-70b-versatile',
  openrouter: 'openai/gpt-4o-mini',
  custom: 'llama3.2',
};

export const DEFAULT_BASE_URLS: Record<AiProvider, string> = {
  none: '',
  openai: 'https://api.openai.com/v1',
  gemini: 'https://generativelanguage.googleapis.com/v1beta',
  anthropic: 'https://api.anthropic.com/v1',
  groq: 'https://api.groq.com/openai/v1',
  openrouter: 'https://openrouter.ai/api/v1',
  custom: 'http://localhost:11434/v1',
};

const AI_CONFIG_STORAGE_KEY = 'chess-review-ai-config';
const PKCE_VERIFIER_SESSION_KEY = 'chess-review-openrouter-pkce-verifier';

export function getDefaultAiConfig(): AiCoachConfig {
  return {
    provider: 'none',
    apiKey: '',
    model: '',
    baseUrl: '',
    tone: 'didactic',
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
    return {
      provider,
      apiKey: parsed.apiKey ?? '',
      model: parsed.model ?? DEFAULT_MODELS[provider],
      baseUrl: parsed.baseUrl ?? DEFAULT_BASE_URLS[provider],
      tone: parsed.tone === 'casual' ? 'casual' : 'didactic',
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
  const { system, user, engineEval } = buildAiCoachPrompt(payload);

  if (config.provider === 'gemini') {
    const endpoint = `${baseUrl}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(config.apiKey.trim())}`;
    const res = await fetch(endpoint, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      signal,
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: user }] }],
        generationConfig: { temperature: 0.3, maxOutputTokens: 220 },
      }),
    });
    if (!res.ok) {
      throw new Error(`Gemini error ${res.status}`);
    }
    const data = (await res.json()) as {
      candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
    };
    const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim();
    if (!text) {
      throw new Error('Empty Gemini response');
    }
    return { text, model, provider: config.provider, engineEval, generatedByAi: true };
  }

  if (config.provider === 'anthropic') {
    const res = await fetch(`${baseUrl}/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': config.apiKey.trim(),
        'anthropic-version': '2023-06-01',
        'anthropic-dangerous-direct-browser-access': 'true',
      },
      signal,
      body: JSON.stringify({
        model,
        max_tokens: 220,
        system,
        messages: [{ role: 'user', content: user }],
      }),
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
  }

  // OpenAI, Groq, OpenRouter, or custom OpenAI-compatible (Ollama / LM Studio)
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (config.apiKey.trim()) {
    headers.Authorization = `Bearer ${config.apiKey.trim()}`;
  }
  if (config.provider === 'openrouter') {
    headers['HTTP-Referer'] = typeof window !== 'undefined' ? window.location.origin : 'https://chess-review.local';
    headers['X-Title'] = 'Chess Review Game';
  }

  const res = await fetch(`${baseUrl}/chat/completions`, {
    method: 'POST',
    headers,
    signal,
    body: JSON.stringify({
      model,
      temperature: 0.3,
      max_tokens: 220,
      messages: [
        { role: 'system', content: system },
        { role: 'user', content: user },
      ],
    }),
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
}
