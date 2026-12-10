import type { FastifyRequest, preHandlerHookHandler } from 'fastify';
import { UnauthorizedError } from './errors.js';

export interface AuthUser {
  id: string;
  email: string;
}

declare module 'fastify' {
  interface FastifyRequest {
    authUser?: AuthUser;
  }
}

export type AccessTokenVerifier = (token: string) => Promise<AuthUser>;

export function extractAccessToken(request: FastifyRequest): string | null {
  const authHeader = request.headers.authorization;
  if (typeof authHeader === 'string' && authHeader.startsWith('Bearer ')) {
    const token = authHeader.slice(7).trim();
    if (token.length > 0) {
      return token;
    }
  }

  const cookieToken = request.cookies?.access_token;
  if (typeof cookieToken === 'string' && cookieToken.length > 0) {
    return cookieToken;
  }

  return null;
}

export function createAuthPreHandler(verifyAccessToken: AccessTokenVerifier): preHandlerHookHandler {
  return async (request) => {
    const token = extractAccessToken(request);
    if (!token) {
      throw new UnauthorizedError('Missing authentication token', 'UNAUTHORIZED');
    }
    try {
      request.authUser = await verifyAccessToken(token);
    } catch {
      throw new UnauthorizedError('Invalid or expired authentication token', 'UNAUTHORIZED');
    }
  };
}

export function requireAuthUser(request: FastifyRequest): AuthUser {
  if (!request.authUser) {
    throw new UnauthorizedError('Authentication required', 'UNAUTHORIZED');
  }
  return request.authUser;
}
