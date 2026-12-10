import crypto from 'node:crypto';
import { hash as argon2Hash, verify as argon2Verify } from '@node-rs/argon2';
import { and, eq, isNull } from 'drizzle-orm';
import { SignJWT, jwtVerify } from 'jose';
import type { AuthUser } from '../../shared/auth.js';
import type { ServerConfig } from '../../shared/config.js';
import type { ServerDb } from '../../shared/db.js';
import type { EmailSender } from '../../shared/email/index.js';
import {
  BadRequestError,
  ConflictError,
  NotFoundError,
  UnauthorizedError,
} from '../../shared/errors.js';
import type { EventBus } from '../../shared/events.js';
import { refreshTokens, users, verificationTokens } from './schema.js';

export interface PublicUser {
  id: string;
  email: string;
  displayName: string;
  emailVerifiedAt: string | null;
  createdAt: string;
}

export interface AuthSessionResult {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
  verificationToken?: string;
}

export interface RegisterInput {
  email: string;
  password: string;
  displayName: string;
}

export interface LoginInput {
  email: string;
  password: string;
}

function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

function hashOpaqueToken(rawToken: string): string {
  return crypto.createHash('sha256').update(rawToken).digest('hex');
}

function generateOpaqueToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

function toPublicUser(row: typeof users.$inferSelect): PublicUser {
  return {
    id: row.id,
    email: row.email,
    displayName: row.displayName,
    emailVerifiedAt: row.emailVerifiedAt ? row.emailVerifiedAt.toISOString() : null,
    createdAt: row.createdAt.toISOString(),
  };
}

export class IdentityService {
  private readonly jwtKey: Uint8Array;

  constructor(
    private readonly db: ServerDb,
    private readonly config: ServerConfig,
    private readonly emailSender: EmailSender,
    private readonly eventBus: EventBus,
  ) {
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

  private async signAccessToken(user: { id: string; email: string }): Promise<string> {
    return new SignJWT({ email: user.email })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(user.id)
      .setIssuedAt()
      .setExpirationTime(`${this.config.JWT_ACCESS_TTL_SECONDS}s`)
      .sign(this.jwtKey);
  }

  private async issueRefreshToken(userId: string, familyId?: string): Promise<string> {
    const rawToken = generateOpaqueToken();
    const tokenHash = hashOpaqueToken(rawToken);
    const expiresAt = new Date(
      Date.now() + this.config.REFRESH_TOKEN_TTL_DAYS * 24 * 60 * 60 * 1000,
    );

    await this.db.insert(refreshTokens).values({
      userId,
      familyId: familyId ?? crypto.randomUUID(),
      tokenHash,
      expiresAt,
    });

    return rawToken;
  }

  private async createAndSendVerificationEmail(user: {
    id: string;
    email: string;
    displayName: string;
  }): Promise<string> {
    const rawToken = generateOpaqueToken();
    const tokenHash = hashOpaqueToken(rawToken);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000);

    await this.db.insert(verificationTokens).values({
      userId: user.id,
      type: 'email_verify',
      tokenHash,
      expiresAt,
    });

    const verifyUrl = `${this.config.APP_ORIGIN.replace(/\/$/, '')}/?verifyEmail=${encodeURIComponent(rawToken)}`;
    await this.emailSender.send({
      to: user.email,
      subject: 'Verify your Chess Review Game account',
      text: `Hi ${user.displayName},\n\nVerify your email by opening this link:\n${verifyUrl}\n\nThis link expires in 24 hours.`,
    });

    return rawToken;
  }

  async register(input: RegisterInput): Promise<AuthSessionResult> {
    const email = normalizeEmail(input.email);
    const existing = await this.db
      .select({ id: users.id })
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (existing.length > 0) {
      throw new ConflictError('An account with this email already exists', 'EMAIL_TAKEN');
    }

    // @node-rs/argon2 defaults to Argon2id (Algorithm.Argon2id = 2)
    const passwordHash = await argon2Hash(input.password, {
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    const [created] = await this.db
      .insert(users)
      .values({
        email,
        passwordHash,
        displayName: input.displayName.trim(),
      })
      .returning();

    if (!created) {
      throw new Error('Failed to create user');
    }

    await this.createAndSendVerificationEmail(created);
    await this.eventBus.emit('user.registered', {
      userId: created.id,
      email: created.email,
    });

    const accessToken = await this.signAccessToken(created);
    const refreshToken = await this.issueRefreshToken(created.id);

    return {
      user: toPublicUser(created),
      accessToken,
      refreshToken,
    };
  }

  async login(input: LoginInput): Promise<AuthSessionResult> {
    const email = normalizeEmail(input.email);
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (!user) {
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const valid = await argon2Verify(user.passwordHash, input.password);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const accessToken = await this.signAccessToken(user);
    const refreshToken = await this.issueRefreshToken(user.id);

    return {
      user: toPublicUser(user),
      accessToken,
      refreshToken,
    };
  }

  async refresh(rawToken: string): Promise<AuthSessionResult> {
    if (!rawToken) {
      throw new UnauthorizedError('Missing refresh token', 'UNAUTHORIZED');
    }

    const tokenHash = hashOpaqueToken(rawToken);
    const [existing] = await this.db
      .select()
      .from(refreshTokens)
      .where(eq(refreshTokens.tokenHash, tokenHash))
      .limit(1);

    if (!existing) {
      throw new UnauthorizedError('Invalid refresh token', 'INVALID_REFRESH_TOKEN');
    }

    if (existing.revokedAt !== null) {
      // Token reuse detected: revoke the entire token family immediately.
      await this.db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(and(eq(refreshTokens.familyId, existing.familyId), isNull(refreshTokens.revokedAt)));
      throw new UnauthorizedError('Refresh token reuse detected', 'REFRESH_TOKEN_REUSED');
    }

    if (existing.expiresAt.getTime() <= Date.now()) {
      await this.db
        .update(refreshTokens)
        .set({ revokedAt: new Date() })
        .where(eq(refreshTokens.id, existing.id));
      throw new UnauthorizedError('Refresh token expired', 'REFRESH_TOKEN_EXPIRED');
    }

    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, existing.userId))
      .limit(1);

    if (!user) {
      throw new UnauthorizedError('User not found', 'UNAUTHORIZED');
    }

    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(eq(refreshTokens.id, existing.id));

    const accessToken = await this.signAccessToken(user);
    const nextRefreshToken = await this.issueRefreshToken(user.id, existing.familyId);

    return {
      user: toPublicUser(user),
      accessToken,
      refreshToken: nextRefreshToken,
    };
  }

  async logout(rawRefreshToken: string | null): Promise<void> {
    if (!rawRefreshToken) {
      return;
    }
    const tokenHash = hashOpaqueToken(rawRefreshToken);
    await this.db
      .update(refreshTokens)
      .set({ revokedAt: new Date() })
      .where(and(eq(refreshTokens.tokenHash, tokenHash), isNull(refreshTokens.revokedAt)));
  }

  async verifyEmail(rawToken: string): Promise<PublicUser> {
    const tokenHash = hashOpaqueToken(rawToken);
    const [tokenRow] = await this.db
      .select()
      .from(verificationTokens)
      .where(
        and(
          eq(verificationTokens.tokenHash, tokenHash),
          eq(verificationTokens.type, 'email_verify'),
        ),
      )
      .limit(1);

    if (!tokenRow || tokenRow.usedAt !== null || tokenRow.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestError('Invalid or expired verification token', 'INVALID_TOKEN');
    }

    const now = new Date();
    await this.db
      .update(verificationTokens)
      .set({ usedAt: now })
      .where(eq(verificationTokens.id, tokenRow.id));

    const [updatedUser] = await this.db
      .update(users)
      .set({ emailVerifiedAt: now, updatedAt: now })
      .where(eq(users.id, tokenRow.userId))
      .returning();

    if (!updatedUser) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    return toPublicUser(updatedUser);
  }

  async resendVerification(userId: string): Promise<{ ok: true }> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    if (!user.emailVerifiedAt) {
      await this.createAndSendVerificationEmail(user);
    }

    return { ok: true };
  }

  async forgotPassword(rawEmail: string): Promise<{ ok: true }> {
    const email = normalizeEmail(rawEmail);
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.email, email))
      .limit(1);

    if (!user) {
      return { ok: true };
    }

    const rawToken = generateOpaqueToken();
    const tokenHash = hashOpaqueToken(rawToken);
    const expiresAt = new Date(Date.now() + 60 * 60 * 1000);

    await this.db.insert(verificationTokens).values({
      userId: user.id,
      type: 'password_reset',
      tokenHash,
      expiresAt,
    });

    const resetUrl = `${this.config.APP_ORIGIN.replace(/\/$/, '')}/?resetPassword=${encodeURIComponent(rawToken)}`;
    await this.emailSender.send({
      to: user.email,
      subject: 'Reset your Chess Review Game password',
      text: `Hi ${user.displayName},\n\nReset your password by opening this link:\n${resetUrl}\n\nThis link expires in 1 hour.`,
    });

    return { ok: true };
  }

  async resetPassword(rawToken: string, newPassword: string): Promise<{ ok: true }> {
    const tokenHash = hashOpaqueToken(rawToken);
    const [tokenRow] = await this.db
      .select()
      .from(verificationTokens)
      .where(
        and(
          eq(verificationTokens.tokenHash, tokenHash),
          eq(verificationTokens.type, 'password_reset'),
        ),
      )
      .limit(1);

    if (!tokenRow || tokenRow.usedAt !== null || tokenRow.expiresAt.getTime() <= Date.now()) {
      throw new BadRequestError('Invalid or expired password reset token', 'INVALID_TOKEN');
    }

    // @node-rs/argon2 defaults to Argon2id (Algorithm.Argon2id = 2)
    const passwordHash = await argon2Hash(newPassword, {
      memoryCost: 19456,
      timeCost: 2,
      parallelism: 1,
    });

    const now = new Date();
    await this.db
      .update(users)
      .set({ passwordHash, updatedAt: now })
      .where(eq(users.id, tokenRow.userId));

    await this.db
      .update(verificationTokens)
      .set({ usedAt: now })
      .where(eq(verificationTokens.id, tokenRow.id));

    await this.db
      .update(refreshTokens)
      .set({ revokedAt: now })
      .where(and(eq(refreshTokens.userId, tokenRow.userId), isNull(refreshTokens.revokedAt)));

    return { ok: true };
  }

  async getProfile(userId: string): Promise<PublicUser> {
    const [user] = await this.db
      .select()
      .from(users)
      .where(eq(users.id, userId))
      .limit(1);

    if (!user) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    return toPublicUser(user);
  }

  async getDisplayNamesByIds(userIds: string[]): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
    for (const id of uniqueIds) {
      const [row] = await this.db
        .select({ id: users.id, displayName: users.displayName })
        .from(users)
        .where(eq(users.id, id))
        .limit(1);
      if (row) {
        map.set(row.id, row.displayName);
      }
    }
    return map;
  }

  async updateProfile(userId: string, displayName: string): Promise<PublicUser> {
    const [updated] = await this.db
      .update(users)
      .set({ displayName: displayName.trim(), updatedAt: new Date() })
      .where(eq(users.id, userId))
      .returning();

    if (!updated) {
      throw new NotFoundError('User not found', 'USER_NOT_FOUND');
    }

    return toPublicUser(updated);
  }
}
