import crypto from 'node:crypto';
import type { PublicUser } from '@chess/contracts';
import { and, eq, inArray, isNull } from 'drizzle-orm';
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
import { sendPasswordResetEmail, sendVerificationEmail } from './authEmails.js';
import { refreshTokens, users, verificationTokens } from './schema.js';
import {
  IdentityTokenService,
  generateOpaqueToken,
  hashOpaqueToken,
  hashPassword,
  verifyPassword,
} from './tokenService.js';

export type { PublicUser };

export interface AuthSessionResult {
  user: PublicUser;
  accessToken: string;
  refreshToken: string;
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
  private readonly tokens: IdentityTokenService;

  constructor(
    private readonly db: ServerDb,
    private readonly config: ServerConfig,
    private readonly emailSender: EmailSender,
  ) {
    this.tokens = new IdentityTokenService(config);
  }

  async verifyAccessToken(token: string): Promise<AuthUser> {
    return this.tokens.verifyAccessToken(token);
  }

  private async issueRefreshToken(userId: string, familyId?: string): Promise<string> {
    const rawToken = generateOpaqueToken();
    const tokenHash = hashOpaqueToken(rawToken);

    await this.db.insert(refreshTokens).values({
      userId,
      familyId: familyId ?? crypto.randomUUID(),
      tokenHash,
      expiresAt: this.tokens.computeRefreshExpiry(),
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

    await sendVerificationEmail(this.emailSender, this.config, user, rawToken);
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

    const passwordHash = await hashPassword(input.password);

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

    const accessToken = await this.tokens.signAccessToken(created);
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

    const valid = await verifyPassword(user.passwordHash, input.password);
    if (!valid) {
      throw new UnauthorizedError('Invalid email or password', 'INVALID_CREDENTIALS');
    }

    const accessToken = await this.tokens.signAccessToken(user);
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

    const accessToken = await this.tokens.signAccessToken(user);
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

    await sendPasswordResetEmail(this.emailSender, this.config, user, rawToken);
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

    const passwordHash = await hashPassword(newPassword);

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

  /**
   * Batch-fetches display names in a single SQL `IN (...)` query (eliminating N+1 queries).
   */
  async getDisplayNamesByIds(userIds: string[]): Promise<Map<string, string>> {
    const map = new Map<string, string>();
    const uniqueIds = Array.from(new Set(userIds.filter(Boolean)));
    if (uniqueIds.length === 0) {
      return map;
    }
    const rows = await this.db
      .select({ id: users.id, displayName: users.displayName })
      .from(users)
      .where(inArray(users.id, uniqueIds));
    for (const row of rows) {
      map.set(row.id, row.displayName);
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
