import { eq } from 'drizzle-orm';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { users } from '../modules/identity/schema.js';
import { createTestContext, type TestContext } from './testDb.js';

function extractCookieValue(setCookieHeader: string | string[] | undefined, name: string): string | null {
  if (!setCookieHeader) return null;
  const list = Array.isArray(setCookieHeader) ? setCookieHeader : [setCookieHeader];
  for (const raw of list) {
    const [pair] = raw.split(';');
    if (!pair) continue;
    const eqIndex = pair.indexOf('=');
    if (eqIndex === -1) continue;
    const k = pair.slice(0, eqIndex).trim();
    const v = pair.slice(eqIndex + 1).trim();
    if (k === name) return v;
  }
  return null;
}

function extractTokenFromEmail(text: string, paramName: string): string {
  const match = text.match(new RegExp(`${paramName}=([^\\s&]+)`));
  if (!match || !match[1]) {
    throw new Error(`Token ${paramName} not found in email text: ${text}`);
  }
  return decodeURIComponent(match[1]);
}

describe('Identity & Authentication Integration', () => {
  let ctx: TestContext;

  beforeAll(async () => {
    ctx = await createTestContext();
  });

  afterAll(async () => {
    await ctx.close();
  });

  it('registers with Argon2id, sends verification email, and rejects duplicate emails', async () => {
    const res = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        email: 'Alice@Example.com',
        password: 'StrongPassword123!',
        displayName: 'Alice',
      },
    });

    expect(res.statusCode).toBe(201);
    const body = res.json() as {
      user: { id: string; email: string; displayName: string; emailVerifiedAt: string | null };
      accessToken: string;
      refreshToken: string;
    };

    expect(body.user.email).toBe('alice@example.com');
    expect(body.user.displayName).toBe('Alice');
    expect(body.user.emailVerifiedAt).toBeNull();
    expect(body.accessToken).toBeTruthy();
    expect(body.refreshToken).toBeTruthy();

    const accessCookie = extractCookieValue(res.headers['set-cookie'], 'access_token');
    const refreshCookie = extractCookieValue(res.headers['set-cookie'], 'refresh_token');
    expect(accessCookie).toBe(body.accessToken);
    expect(refreshCookie).toBe(body.refreshToken);

    const [dbUser] = await ctx.db
      .select()
      .from(users)
      .where(eq(users.id, body.user.id))
      .limit(1);
    expect(dbUser?.passwordHash.startsWith('$argon2id$')).toBe(true);

    expect(ctx.emailSender.sentMessages.length).toBeGreaterThanOrEqual(1);
    const lastEmail = ctx.emailSender.sentMessages[ctx.emailSender.sentMessages.length - 1]!;
    expect(lastEmail.to).toBe('alice@example.com');
    expect(lastEmail.text).toContain('verifyEmail=');

    const dup = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        email: 'alice@example.com',
        password: 'StrongPassword123!',
        displayName: 'Alice Clone',
      },
    });
    expect(dup.statusCode).toBe(409);
  });

  it('verifies email, reads and updates /api/me via Bearer and cookie', async () => {
    const lastEmail = ctx.emailSender.sentMessages[ctx.emailSender.sentMessages.length - 1]!;
    const verifyToken = extractTokenFromEmail(lastEmail.text, 'verifyEmail');

    const verifyRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/verify-email',
      payload: { token: verifyToken },
    });
    expect(verifyRes.statusCode).toBe(200);
    const verifiedBody = verifyRes.json() as { user: { emailVerifiedAt: string | null } };
    expect(verifiedBody.user.emailVerifiedAt).not.toBeNull();

    // Login
    const badLogin = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'alice@example.com', password: 'WrongPassword' },
    });
    expect(badLogin.statusCode).toBe(401);

    const loginRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'alice@example.com', password: 'StrongPassword123!' },
    });
    expect(loginRes.statusCode).toBe(200);
    const loginBody = loginRes.json() as { accessToken: string };

    // Bearer access
    const meBearer = await ctx.app.inject({
      method: 'GET',
      url: '/api/me',
      headers: { authorization: `Bearer ${loginBody.accessToken}` },
    });
    expect(meBearer.statusCode).toBe(200);

    // Cookie access + PATCH /api/me
    const patchCookie = await ctx.app.inject({
      method: 'PATCH',
      url: '/api/me',
      cookies: { access_token: loginBody.accessToken },
      payload: { displayName: 'Alice GM' },
    });
    expect(patchCookie.statusCode).toBe(200);
    expect((patchCookie.json() as { user: { displayName: string } }).user.displayName).toBe(
      'Alice GM',
    );
  });

  it('rotates refresh tokens and revokes entire family on reuse', async () => {
    const reg = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        email: 'bob-rotation@example.com',
        password: 'BobPassword123!',
        displayName: 'Bob',
      },
    });
    expect(reg.statusCode).toBe(201);
    const { refreshToken: token1 } = reg.json() as { refreshToken: string };

    // 1. Valid rotation: token1 -> token2
    const refresh1 = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      payload: { refreshToken: token1 },
    });
    expect(refresh1.statusCode).toBe(200);
    const { refreshToken: token2 } = refresh1.json() as { refreshToken: string };
    expect(token2).toBeTruthy();
    expect(token2).not.toBe(token1);

    // 2. Reuse old token1 -> rejected (401) and revokes token family (including token2)
    const reuse = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      payload: { refreshToken: token1 },
    });
    expect(reuse.statusCode).toBe(401);

    // 3. token2 must now also be revoked!
    const afterReuse = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      payload: { refreshToken: token2 },
    });
    expect(afterReuse.statusCode).toBe(401);
  });

  it('revokes refresh token on logout and supports forgot/reset password', async () => {
    const reg = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/register',
      payload: {
        email: 'carol-reset@example.com',
        password: 'InitialPassword123!',
        displayName: 'Carol',
      },
    });
    const { refreshToken } = reg.json() as { refreshToken: string };

    const logoutRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/logout',
      payload: { refreshToken },
    });
    expect(logoutRes.statusCode).toBe(200);

    const refreshAfterLogout = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/refresh',
      payload: { refreshToken },
    });
    expect(refreshAfterLogout.statusCode).toBe(401);

    // Forgot password
    const forgot = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/forgot-password',
      payload: { email: 'carol-reset@example.com' },
    });
    expect(forgot.statusCode).toBe(200);

    const resetEmail = ctx.emailSender.sentMessages[ctx.emailSender.sentMessages.length - 1]!;
    expect(resetEmail.to).toBe('carol-reset@example.com');
    const resetToken = extractTokenFromEmail(resetEmail.text, 'resetPassword');

    const resetRes = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/reset-password',
      payload: { token: resetToken, newPassword: 'NewSecurePassword456!' },
    });
    expect(resetRes.statusCode).toBe(200);

    const oldLogin = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'carol-reset@example.com', password: 'InitialPassword123!' },
    });
    expect(oldLogin.statusCode).toBe(401);

    const newLogin = await ctx.app.inject({
      method: 'POST',
      url: '/api/auth/login',
      payload: { email: 'carol-reset@example.com', password: 'NewSecurePassword456!' },
    });
    expect(newLogin.statusCode).toBe(200);
  });
});
