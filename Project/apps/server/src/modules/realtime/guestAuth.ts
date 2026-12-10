import crypto from 'node:crypto';
import { SignJWT, jwtVerify } from 'jose';
import type { AuthUser } from '../../shared/auth.js';
import type { ServerConfig } from '../../shared/config.js';
import { UnauthorizedError } from '../../shared/errors.js';

export type ParticipantIdentity =
  | { kind: 'user'; userId: string; displayName: string }
  | { kind: 'guest'; guestId: string; displayName: string };

export interface GuestTokenPayload {
  guestId: string;
  displayName: string;
  token: string;
}

export class GuestAuthService {
  private readonly jwtKey: Uint8Array;

  constructor(config: ServerConfig) {
    this.jwtKey = new TextEncoder().encode(config.JWT_SECRET);
  }

  async issueGuestToken(displayName?: string): Promise<GuestTokenPayload> {
    const guestId = `guest_${crypto.randomUUID()}`;
    const cleanName =
      displayName && displayName.trim().length >= 2
        ? displayName.trim().slice(0, 40)
        : `Guest-${guestId.slice(6, 10).toUpperCase()}`;

    const token = await new SignJWT({ typ: 'guest', displayName: cleanName })
      .setProtectedHeader({ alg: 'HS256' })
      .setSubject(guestId)
      .setIssuedAt()
      .setExpirationTime('24h')
      .sign(this.jwtKey);

    return {
      guestId,
      displayName: cleanName,
      token,
    };
  }

  async verifyGuestToken(token: string): Promise<{ guestId: string; displayName: string }> {
    try {
      const { payload } = await jwtVerify(token, this.jwtKey, {
        algorithms: ['HS256'],
      });
      if (
        payload.typ !== 'guest' ||
        typeof payload.sub !== 'string' ||
        typeof payload.displayName !== 'string'
      ) {
        throw new UnauthorizedError('Invalid guest token', 'UNAUTHORIZED');
      }
      return {
        guestId: payload.sub,
        displayName: payload.displayName,
      };
    } catch {
      throw new UnauthorizedError('Invalid or expired guest token', 'UNAUTHORIZED');
    }
  }
}

export function participantKey(p: ParticipantIdentity): string {
  return p.kind === 'user' ? `user:${p.userId}` : `guest:${p.guestId}`;
}

export function sameParticipant(a: ParticipantIdentity, b: ParticipantIdentity): boolean {
  return participantKey(a) === participantKey(b);
}

export async function resolveOptionalParticipant(options: {
  accessToken: string | null;
  guestToken: string | null;
  verifyUserToken: (token: string) => Promise<AuthUser>;
  getUserDisplayName: (userId: string) => Promise<string>;
  guestAuth: GuestAuthService;
}): Promise<ParticipantIdentity | null> {
  if (options.accessToken) {
    try {
      const user = await options.verifyUserToken(options.accessToken);
      const displayName = await options.getUserDisplayName(user.id);
      return {
        kind: 'user',
        userId: user.id,
        displayName,
      };
    } catch {
      // Fall through to guest token if access token is invalid/expired
    }
  }

  if (options.guestToken) {
    const guest = await options.guestAuth.verifyGuestToken(options.guestToken);
    return {
      kind: 'guest',
      guestId: guest.guestId,
      displayName: guest.displayName,
    };
  }

  return null;
}
