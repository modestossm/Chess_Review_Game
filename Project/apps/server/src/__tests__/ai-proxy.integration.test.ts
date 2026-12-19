import { Writable } from 'node:stream';
import { PGlite } from '@electric-sql/pglite';
import { sql } from 'drizzle-orm';
import { drizzle as drizzlePglite } from 'drizzle-orm/pglite';
import { migrate as migratePglite } from 'drizzle-orm/pglite/migrator';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { buildApp } from '../app.js';
import { loadConfig } from '../shared/config.js';
import { getDefaultMigrationsFolder, type ServerDb } from '../shared/db.js';
import { ConsoleEmailSender } from '../shared/email/index.js';

describe('Stage 5.1 AI Capabilities & Stateless CORS Proxy', () => {
  let pglite: PGlite;
  let db: ServerDb;
  const logLines: string[] = [];
  const logStream = new Writable({
    write(chunk, _encoding, callback) {
      logLines.push(chunk.toString());
      callback();
    },
  });

  const capturedCalls: Array<{ url: string; headers: Record<string, string>; body: string }> = [];
  let forceUpstreamError = false;

  const mockAiFetch: typeof fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input.toString();
    const rawHeaders = (init?.headers ?? {}) as Record<string, string>;
    capturedCalls.push({
      url,
      headers: rawHeaders,
      body: typeof init?.body === 'string' ? init.body : '',
    });

    if (forceUpstreamError) {
      return new Response(
        JSON.stringify({ error: { message: 'Invalid key sk-secret-never-log-123456' } }),
        { status: 401, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.includes('generativelanguage.googleapis.com') && url.endsWith('/models')) {
      return new Response(
        JSON.stringify({
          models: [
            { name: 'models/gemini-2.5-flash', supportedGenerationMethods: ['generateContent'] },
            { name: 'models/embedding-001', supportedGenerationMethods: ['embedContent'] },
          ],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.includes('generativelanguage.googleapis.com')) {
      return new Response(
        JSON.stringify({
          candidates: [{ content: { parts: [{ text: 'Gemini explanation text.' }] } }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    if (url.includes('api.anthropic.com')) {
      return new Response(
        JSON.stringify({
          content: [{ type: 'text', text: 'Anthropic explanation text.' }],
        }),
        { status: 200, headers: { 'Content-Type': 'application/json' } },
      );
    }

    return new Response(
      JSON.stringify({
        choices: [{ message: { content: 'OpenAI explanation text.' } }],
      }),
      { status: 200, headers: { 'Content-Type': 'application/json' } },
    );
  };

  let app: Awaited<ReturnType<typeof buildApp>>;

  beforeAll(async () => {
    pglite = new PGlite();
    const drizzleDb = drizzlePglite(pglite);
    await migratePglite(drizzleDb, { migrationsFolder: getDefaultMigrationsFolder() });
    db = drizzleDb as unknown as ServerDb;

    const config = loadConfig({
      NODE_ENV: 'test',
      JWT_SECRET: 'test-ai-proxy-secret-key-at-least-32-chars',
      APP_ORIGIN: 'http://localhost:5173',
      COOKIE_SECURE: 'false',
      AI_PROXY_ENABLED: 'true',
      OPENAI_OAUTH_CLIENT_ID: 'oaiapp_test_client_123',
    });

    app = await buildApp({
      config,
      db,
      pingDb: async () => {
        await db.execute(sql`SELECT 1`);
        return true;
      },
      emailSender: new ConsoleEmailSender({ logToConsole: false }),
      disableRateLimit: true,
      disableLogging: false,
      loggerStream: logStream,
      aiFetch: mockAiFetch,
    });
  });

  afterAll(async () => {
    await app.close();
    await pglite.close();
    vi.restoreAllMocks();
  });

  it('exposes AI capabilities including OpenAI OAuth configuration and proxy status', async () => {
    const res = await app.inject({
      method: 'GET',
      url: '/api/ai/capabilities',
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as {
      proxyEnabled: boolean;
      allowedProxyProviders: string[];
      openaiOAuth: { enabled: boolean; clientId: string | null; authorizeUrl: string };
    };
    expect(body.proxyEnabled).toBe(true);
    expect(body.allowedProxyProviders).toContain('openai');
    expect(body.allowedProxyProviders).toContain('gemini');
    expect(body.openaiOAuth.enabled).toBe(true);
    expect(body.openaiOAuth.clientId).toBe('oaiapp_test_client_123');
  });

  it('forwards BYOK requests statelessly across providers without logging the API key', async () => {
    const secretKey = 'sk-secret-never-log-123456';
    logLines.length = 0;
    capturedCalls.length = 0;

    const openaiRes = await app.inject({
      method: 'POST',
      url: '/api/ai/proxy/explain',
      headers: {
        'x-provider-api-key': secretKey,
      },
      payload: {
        provider: 'openai',
        model: 'gpt-4o-mini',
        system: 'Be concise.',
        user: 'Explain 1. e4',
      },
    });
    expect(openaiRes.statusCode).toBe(200);
    expect((openaiRes.json() as { text: string }).text).toBe('OpenAI explanation text.');
    expect(capturedCalls[0]?.headers.Authorization).toBe(`Bearer ${secretKey}`);

    // Gemini forwards via x-goog-api-key header (never query param)
    const geminiRes = await app.inject({
      method: 'POST',
      url: '/api/ai/proxy/explain',
      headers: {
        'x-provider-api-key': secretKey,
      },
      payload: {
        provider: 'gemini',
        model: 'gemini-2.0-flash',
        system: 'Be concise.',
        user: 'Explain 1. d4',
      },
    });
    expect(geminiRes.statusCode).toBe(200);
    expect(capturedCalls[1]?.url).not.toContain(secretKey);
    expect(capturedCalls[1]?.headers['x-goog-api-key']).toBe(secretKey);

    // Anthropic
    const anthropicRes = await app.inject({
      method: 'POST',
      url: '/api/ai/proxy/explain',
      headers: {
        'x-provider-api-key': secretKey,
      },
      payload: {
        provider: 'anthropic',
        model: 'claude-3-5-haiku-latest',
        system: 'Be concise.',
        user: 'Explain 1. c4',
      },
    });
    expect(anthropicRes.statusCode).toBe(200);
    expect(capturedCalls[2]?.headers['x-api-key']).toBe(secretKey);

    // Upstream error case: key must STILL never appear in response or logs
    forceUpstreamError = true;
    const errRes = await app.inject({
      method: 'POST',
      url: '/api/ai/proxy/explain',
      headers: {
        'x-provider-api-key': secretKey,
      },
      payload: {
        provider: 'openai',
        model: 'gpt-4o-mini',
        system: 'Be concise.',
        user: 'Explain 1. Nf3',
      },
    });
    forceUpstreamError = false;

    expect(errRes.statusCode).toBe(502);
    expect(errRes.body).not.toContain(secretKey);

    // Verify captured Pino logs do not contain the raw API key anywhere
    const allLogs = logLines.join('\n');
    expect(allLogs.length).toBeGreaterThan(0);
    expect(allLogs).not.toContain(secretKey);
  });

  it('rejects missing API key and disallowed providers', async () => {
    const missingKey = await app.inject({
      method: 'POST',
      url: '/api/ai/proxy/explain',
      payload: {
        provider: 'openai',
        model: 'gpt-4o-mini',
        system: 'Be concise.',
        user: 'Explain 1. e4',
      },
    });
    expect(missingKey.statusCode).toBe(400);

    const badProvider = await app.inject({
      method: 'POST',
      url: '/api/ai/proxy/explain',
      headers: { 'x-provider-api-key': 'sk-test' },
      payload: {
        provider: 'custom',
        model: 'llama3.2',
        system: 'Be concise.',
        user: 'Explain 1. e4',
      },
    });
    expect(badProvider.statusCode).toBe(400);
  });

  it('lists available provider models statelessly via /api/ai/proxy/models without logging key', async () => {
    const secretKey = 'sk-secret-models-never-log';
    logLines.length = 0;

    const res = await app.inject({
      method: 'POST',
      url: '/api/ai/proxy/models',
      headers: { 'x-provider-api-key': secretKey },
      payload: { provider: 'gemini' },
    });

    expect(res.statusCode).toBe(200);
    const body = res.json() as { models: string[] };
    expect(body.models).toEqual(['gemini-2.5-flash']);
    expect(logLines.join('\n')).not.toContain(secretKey);
  });

  it('forwards reasoningEffort properly for OpenAI reasoning models via proxy', async () => {
    capturedCalls.length = 0;
    const res = await app.inject({
      method: 'POST',
      url: '/api/ai/proxy/explain',
      headers: { 'x-provider-api-key': 'sk-reasoning-test' },
      payload: {
        provider: 'openai',
        model: 'o4-mini',
        system: 'Be concise.',
        user: 'Explain 1. e4',
        reasoningEffort: 'low',
      },
    });
    expect(res.statusCode).toBe(200);
    const sent = JSON.parse(capturedCalls[0]?.body ?? '{}') as Record<string, unknown>;
    expect(sent.reasoning_effort).toBe('low');
    expect(sent.max_completion_tokens).toBe(900);
    expect(sent.temperature).toBeUndefined();
  });

  it('accepts large holistic JSON prompts without logging the API key', async () => {
    const secretKey = 'sk-holistic-never-log-98765';
    logLines.length = 0;
    capturedCalls.length = 0;

    const largeUserPrompt = `GAME_TIMELINE\n${'p1 1. e4 [o/book] +0.2->+0.2\n'.repeat(450)}`;
    expect(largeUserPrompt.length).toBeGreaterThan(10_000);

    const res = await app.inject({
      method: 'POST',
      url: '/api/ai/proxy/explain',
      headers: { 'x-provider-api-key': secretKey },
      payload: {
        provider: 'openai',
        model: 'gpt-4o-mini',
        system: 'Reply in strict JSON.',
        user: largeUserPrompt,
        maxTokens: 4096,
        responseFormat: 'json',
      },
    });
    expect(res.statusCode).toBe(200);
    const sent = JSON.parse(capturedCalls[0]?.body ?? '{}') as {
      max_tokens?: number;
      response_format?: { type?: string };
    };
    expect(sent.max_tokens).toBe(4096);
    expect(sent.response_format?.type).toBe('json_object');
    expect(logLines.join('\n')).not.toContain(secretKey);
  });
});
