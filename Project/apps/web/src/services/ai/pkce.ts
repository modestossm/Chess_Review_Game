import { readStorage, removeStorage, writeStorage } from '../clientStorage';
import { DEFAULT_BASE_URLS, DEFAULT_MODELS, loadAiConfig, saveAiConfig } from './config';
import type { AiCoachConfig, OpenAiOAuthCapabilities } from './types';

const PKCE_VERIFIER_SESSION_KEY = 'chess-review-openrouter-pkce-verifier';
const OPENAI_PKCE_VERIFIER_KEY = 'chess-review-openai-pkce-verifier';
const OPENAI_PKCE_STATE_KEY = 'chess-review-openai-pkce-state';

function base64UrlEncode(bytes: Uint8Array): string {
  let binary = '';
  for (const b of bytes) {
    binary += String.fromCharCode(b);
  }
  return btoa(binary).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

async function generatePkceChallenge(): Promise<{ verifier: string; challenge: string }> {
  if (typeof window === 'undefined' || !window.crypto?.subtle) {
    throw new Error('WebCrypto is required for PKCE login');
  }
  const verifierBytes = new Uint8Array(32);
  window.crypto.getRandomValues(verifierBytes);
  const verifier = base64UrlEncode(verifierBytes);
  const digest = await window.crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier));
  const challenge = base64UrlEncode(new Uint8Array(digest));
  return { verifier, challenge };
}

function generateRandomState(): string {
  const stateBytes = new Uint8Array(16);
  window.crypto.getRandomValues(stateBytes);
  return base64UrlEncode(stateBytes);
}

function persistOAuthConfig(provider: 'openrouter' | 'openai_oauth', apiKey: string): AiCoachConfig {
  const existing = loadAiConfig();
  const next: AiCoachConfig = {
    ...existing,
    provider,
    apiKey,
    model:
      existing.provider === provider && existing.model ? existing.model : DEFAULT_MODELS[provider],
    baseUrl: DEFAULT_BASE_URLS[provider],
  };
  saveAiConfig(next);
  return next;
}

export async function startOpenRouterPkceLogin(callbackUrl?: string): Promise<void> {
  const { verifier, challenge } = await generatePkceChallenge();
  writeStorage(PKCE_VERIFIER_SESSION_KEY, verifier, 'session');

  const redirectUri = callbackUrl ?? `${window.location.origin}${window.location.pathname}`;
  const authUrl = new URL('https://openrouter.ai/auth');
  authUrl.searchParams.set('callback_url', redirectUri);
  authUrl.searchParams.set('code_challenge', challenge);
  authUrl.searchParams.set('code_challenge_method', 'S256');
  window.location.assign(authUrl.toString());
}

export function hasPendingOpenRouterPkce(): boolean {
  return Boolean(readStorage(PKCE_VERIFIER_SESSION_KEY, 'session'));
}

export async function completeOpenRouterPkceCallback(code: string): Promise<AiCoachConfig> {
  if (typeof window === 'undefined') {
    throw new Error('Browser environment required');
  }
  const verifier = readStorage(PKCE_VERIFIER_SESSION_KEY, 'session');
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

  removeStorage(PKCE_VERIFIER_SESSION_KEY, 'session');
  return persistOAuthConfig('openrouter', data.key);
}

export async function startOpenAiOAuthPkceLogin(
  oauthConfig: OpenAiOAuthCapabilities,
  callbackUrl?: string,
): Promise<void> {
  if (!oauthConfig.enabled || !oauthConfig.clientId) {
    throw new Error('OpenAI OAuth client is not configured on the server.');
  }
  const { verifier, challenge } = await generatePkceChallenge();
  const state = generateRandomState();

  writeStorage(OPENAI_PKCE_VERIFIER_KEY, verifier, 'session');
  writeStorage(OPENAI_PKCE_STATE_KEY, state, 'session');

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
  return Boolean(
    readStorage(OPENAI_PKCE_VERIFIER_KEY, 'session') &&
      readStorage(OPENAI_PKCE_STATE_KEY, 'session'),
  );
}

export async function completeOpenAiOAuthCallback(
  code: string,
  state: string,
  oauthConfig: OpenAiOAuthCapabilities,
  callbackUrl?: string,
): Promise<AiCoachConfig> {
  if (typeof window === 'undefined') {
    throw new Error('Browser environment required');
  }
  const verifier = readStorage(OPENAI_PKCE_VERIFIER_KEY, 'session');
  const expectedState = readStorage(OPENAI_PKCE_STATE_KEY, 'session');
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

  removeStorage(OPENAI_PKCE_VERIFIER_KEY, 'session');
  removeStorage(OPENAI_PKCE_STATE_KEY, 'session');
  return persistOAuthConfig('openai_oauth', data.access_token);
}
