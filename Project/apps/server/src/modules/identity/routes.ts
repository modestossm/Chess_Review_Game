import type { FastifyInstance, FastifyReply, FastifyRequest, preHandlerHookHandler } from 'fastify';
import { z } from 'zod';
import { requireAuthUser } from '../../shared/auth.js';
import type { ServerConfig } from '../../shared/config.js';
import type { AuthSessionResult, IdentityService } from './service.js';

const registerBodySchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(8).max(128),
  displayName: z.string().trim().min(2).max(60),
});

const loginBodySchema = z.object({
  email: z.string().email().max(254),
  password: z.string().min(1).max(128),
});

const refreshBodySchema = z
  .object({
    refreshToken: z.string().min(1).optional(),
  })
  .optional();

const verifyEmailBodySchema = z.object({
  token: z.string().min(1),
});

const forgotPasswordBodySchema = z.object({
  email: z.string().email().max(254),
});

const resetPasswordBodySchema = z.object({
  token: z.string().min(1),
  newPassword: z.string().min(8).max(128),
});

const updateProfileBodySchema = z.object({
  displayName: z.string().trim().min(2).max(60),
});

function setSessionCookies(
  reply: FastifyReply,
  config: ServerConfig,
  session: AuthSessionResult,
): void {
  reply.setCookie('access_token', session.accessToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.COOKIE_SECURE,
    path: '/',
    maxAge: config.JWT_ACCESS_TTL_SECONDS,
  });

  reply.setCookie('refresh_token', session.refreshToken, {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.COOKIE_SECURE,
    path: '/api/auth',
    maxAge: config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60,
  });
}

function clearSessionCookies(reply: FastifyReply, config: ServerConfig): void {
  reply.clearCookie('access_token', {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.COOKIE_SECURE,
    path: '/',
  });
  reply.clearCookie('refresh_token', {
    httpOnly: true,
    sameSite: 'lax',
    secure: config.COOKIE_SECURE,
    path: '/api/auth',
  });
}

function extractRefreshToken(request: FastifyRequest): string | null {
  const cookieToken = request.cookies?.refresh_token;
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }

  const headerToken = request.headers['x-refresh-token'];
  if (typeof headerToken === 'string' && headerToken.length > 0) {
    return headerToken;
  }

  const parsedBody = refreshBodySchema.safeParse(request.body);
  if (parsedBody.success && parsedBody.data?.refreshToken) {
    return parsedBody.data.refreshToken;
  }

  return null;
}

export function registerIdentityRoutes(
  app: FastifyInstance,
  service: IdentityService,
  config: ServerConfig,
  authenticate: preHandlerHookHandler,
  options?: { disableRateLimit?: boolean },
): void {
  const authRateLimit = options?.disableRateLimit
    ? undefined
    : {
        rateLimit: {
          max: 20,
          timeWindow: '1 minute',
        },
      };

  app.post('/api/auth/register', { config: authRateLimit }, async (request, reply) => {
    const body = registerBodySchema.parse(request.body);
    const session = await service.register(body);
    setSessionCookies(reply, config, session);
    return reply.status(201).send(session);
  });

  app.post('/api/auth/login', { config: authRateLimit }, async (request, reply) => {
    const body = loginBodySchema.parse(request.body);
    const session = await service.login(body);
    setSessionCookies(reply, config, session);
    return reply.status(200).send(session);
  });

  app.post('/api/auth/refresh', { config: authRateLimit }, async (request, reply) => {
    const rawRefresh = extractRefreshToken(request);
    const session = await service.refresh(rawRefresh ?? '');
    setSessionCookies(reply, config, session);
    return reply.status(200).send(session);
  });

  app.post('/api/auth/logout', async (request, reply) => {
    const rawRefresh = extractRefreshToken(request);
    await service.logout(rawRefresh);
    clearSessionCookies(reply, config);
    return reply.status(200).send({ ok: true });
  });

  app.post('/api/auth/verify-email', async (request, reply) => {
    const body = verifyEmailBodySchema.parse(request.body);
    const user = await service.verifyEmail(body.token);
    return reply.status(200).send({ user });
  });

  app.post(
    '/api/auth/resend-verification',
    { preHandler: [authenticate], config: authRateLimit },
    async (request, reply) => {
      const authUser = requireAuthUser(request);
      const result = await service.resendVerification(authUser.id);
      return reply.status(200).send(result);
    },
  );

  app.post('/api/auth/forgot-password', { config: authRateLimit }, async (request, reply) => {
    const body = forgotPasswordBodySchema.parse(request.body);
    const result = await service.forgotPassword(body.email);
    return reply.status(200).send(result);
  });

  app.post('/api/auth/reset-password', { config: authRateLimit }, async (request, reply) => {
    const body = resetPasswordBodySchema.parse(request.body);
    const result = await service.resetPassword(body.token, body.newPassword);
    clearSessionCookies(reply, config);
    return reply.status(200).send(result);
  });

  app.get('/api/me', { preHandler: [authenticate] }, async (request, reply) => {
    const authUser = requireAuthUser(request);
    const user = await service.getProfile(authUser.id);
    return reply.status(200).send({ user });
  });

  app.patch('/api/me', { preHandler: [authenticate] }, async (request, reply) => {
    const authUser = requireAuthUser(request);
    const body = updateProfileBodySchema.parse(request.body);
    const user = await service.updateProfile(authUser.id, body.displayName);
    return reply.status(200).send({ user });
  });
}
