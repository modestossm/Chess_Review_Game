import crypto from 'node:crypto';
import { hash as argon2Hash, verify as argon2Verify } from '@node-rs/argon2';
import { SignJWT, jwtVerify } from 'jose';
import type { AuthUser } from '../../shared/auth.js';
import type { ServerConfig } from '../../shared/config.js';
import { UnauthorizedError } from '../../shared/errors.js';

// @node-rs/argon2 defaults to Argon2id (Algorithm.Argon2id = 2)
export const ARGON2_OPTIONS = {
  memoryCost: 19456,
  timeCost: 2,
  parallelism: 1,
} as const;

export function hashPassword(password: string): Promise<string> {
  return argon2Hash(password, ARGON2_OPTIONS);
}

export function verifyPassword(passwordHash: string, password: string): Promise<boolean> {
  return argon2Verify(passwordHash, password);
}

export function hashOpaqueToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

export function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

export class IdentityTokenService {
  private readonly jwtKey: Uint8Array;

  constructor(private readonly config: ServerConfig) {
    this.jwtKey = new TextEncoder().encode(config.JWT_SECRET);
  }

  async verifyAccessToken(token: string): Promise<AuthUser> {
    const { payload } = await jwtVerify(token, this.jwtKey, {
      algorithms: ['HS256'],
    });
    if (typeof payload.sub !== 'string' || typeof payload.email !== 'string') {
      throw new UnauthorizedError('Invalid token claims', 'UNAUTHORIZED');
    }
    return {
      id: payload.sub,
      email: payload.email,
    };
  }

  async signAccessToken(user: { id: string; email: string }): Promise<string> {
    return new SignJWT({ email: user.email })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(`${this.config.JWT_ACCESS_TTL_SECONDS}s`)
      .sign(this.jwtKey);
  }

  computeRefreshExpiry(): Date {
    return new Date(Date.now() + this.config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000);
  }
}
