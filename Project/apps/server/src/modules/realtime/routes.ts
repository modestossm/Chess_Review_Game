import type { FastifyInstance, FastifyRequest } from 'fastify';
import { z } from 'zod';
import type { AuthUser } from '../../shared/auth.js';
import { UnauthorizedError } from '../../shared/errors.js';
import {
  resolveOptionalParticipant,
  type GuestAuthService,
  type ParticipantIdentity,
} from './guestAuth.js';
import { assertCanCreateOrJoin, type RealtimeRoomManager } from './roomManager.js';

const guestTokenBodySchema = z
  .object({
    displayName: z.string().trim().min(2).max(40).optional(),
  })
  .optional();

const createRoomBodySchema = z.object({
  timeControlKey: z.enum(['1+0', '2+1', '3+2', '5+0', '10+0', '15+10', 'unlimited']),
});

const roomCodeParamsSchema = z.object({
  roomCode: z.string().trim().min(4).max(16),
});

const matchIdParamsSchema = z.object({
  id: z.string().uuid(),
});

const wsClientMessageSchema = z.discriminatedUnion('type', [
  z.object({
    type: z.literal('room:join'),
    roomCode: z.string().trim().min(4).max(16),
  }),
  z.object({
    type: z.literal('room:leave'),
    roomCode: z.string().trim().min(4).max(16).optional(),
  }),
  z.object({
    type: z.literal('queue:join'),
    timeControlKey: z.enum(['1+0', '2+1', '3+2', '5+0', '10+0', '15+10']),
  }),
  z.object({
    type: z.literal('queue:leave'),
  }),
  z.object({
    type: z.literal('move'),
    roomCode: z.string().trim().min(4).max(16),
    from: z.string().regex(/^[a-h][1-8]$/),
    to: z.string().regex(/^[a-h][1-8]$/),
    promotion: z.enum(['q', 'r', 'b', 'n']).optional(),
  }),
  z.object({
    type: z.literal('resign'),
    roomCode: z.string().trim().min(4).max(16),
  }),
  z.object({
    type: z.literal('draw:offer'),
    roomCode: z.string().trim().min(4).max(16),
  }),
  z.object({
    type: z.literal('draw:accept'),
    roomCode: z.string().trim().min(4).max(16),
  }),
  z.object({
    type: z.literal('draw:decline'),
    roomCode: z.string().trim().min(4).max(16),
  }),
  z.object({
    type: z.literal('rematch:offer'),
    roomCode: z.string().trim().min(4).max(16),
  }),
  z.object({
    type: z.literal('rematch:accept'),
    roomCode: z.string().trim().min(4).max(16),
  }),
  z.object({
    type: z.literal('ping'),
  }),
]);

function extractHttpTokens(request: FastifyRequest): {
  accessToken: string | null;
  guestToken: string | null;
} {
  const authHeader = request.headers.authorization;
  const bearerToken =
    typeof authHeader === 'string' && authHeader.startsWith('Bearer ')
      ? authHeader.slice(7).trim()
      : null;

  const accessCookie =
    typeof request.cookies?.access_token === 'string' ? request.cookies.access_token : null;

  const guestHeader = request.headers['x-guest-token'];
  const guestToken = typeof guestHeader === 'string' && guestHeader.length > 0 ? guestHeader : null;

  return {
    accessToken: bearerToken || accessCookie,
    guestToken,
  };
}

export function registerRealtimeRoutes(
  app: FastifyInstance,
  deps: {
    roomManager: RealtimeRoomManager;
    guestAuth: GuestAuthService;
    verifyUserToken: (token: string) => Promise<AuthUser>;
    getUserDisplayName: (userId: string) => Promise<string>;
    disableRateLimit?: boolean;
  },
): void {
  const resolveFromHttp = async (request: FastifyRequest): Promise<ParticipantIdentity> => {
    const { accessToken, guestToken } = extractHttpTokens(request);
    const participant = await resolveOptionalParticipant({
      accessToken,
      guestToken,
      verifyUserToken: deps.verifyUserToken,
      getUserDisplayName: deps.getUserDisplayName,
      guestAuth: deps.guestAuth,
    });
    return assertCanCreateOrJoin(participant);
  };

  app.post(
    '/api/realtime/guest-token',
    {
      config: deps.disableRateLimit
        ? undefined
        : {
            rateLimit: {
              max: 30,
              timeWindow: '1 minute',
            },
          },
    },
    async (request, reply) => {
      const body = guestTokenBodySchema.parse(request.body);
      const guest = await deps.guestAuth.issueGuestToken(body?.displayName);
      return reply.status(201).send(guest);
    },
  );

  app.post('/api/realtime/rooms', async (request, reply) => {
    const participant = await resolveFromHttp(request);
    const body = createRoomBodySchema.parse(request.body);
    const match = await deps.roomManager.createPrivateRoom(participant, body.timeControlKey);
    return reply.status(201).send({ match });
  });

  app.get('/api/realtime/rooms/mine', async (request, reply) => {
    const participant = await resolveFromHttp(request);
    const rooms = deps.roomManager.listActiveRoomsForParticipant(participant);
    return reply.status(200).send({ rooms });
  });

  app.delete('/api/realtime/rooms/:roomCode', async (request, reply) => {
    const participant = await resolveFromHttp(request);
    const params = roomCodeParamsSchema.parse(request.params);
    await deps.roomManager.cancelWaitingRoom(participant, params.roomCode);
    return reply.status(200).send({ ok: true });
  });

  app.get('/api/realtime/rooms/:roomCode', async (request, reply) => {
    const params = roomCodeParamsSchema.parse(request.params);
    const match = await deps.roomManager.getRoomSnapshot(params.roomCode);
    return reply.status(200).send({ match });
  });

  app.post('/api/realtime/rooms/:roomCode/join', async (request, reply) => {
    const participant = await resolveFromHttp(request);
    const params = roomCodeParamsSchema.parse(request.params);
    const match = await deps.roomManager.joinPrivateRoom(participant, params.roomCode);
    return reply.status(200).send({ match });
  });

  app.get('/api/realtime/matches/:id', async (request, reply) => {
    const params = matchIdParamsSchema.parse(request.params);
    const match = await deps.roomManager.getMatchSnapshotById(params.id);
    return reply.status(200).send({ match });
  });

  app.get('/ws', { websocket: true }, async (socket, request) => {
    const query = request.query as { token?: string } | undefined;
    const queryToken = typeof query?.token === 'string' && query.token.length > 0 ? query.token : null;
    const { accessToken: headerOrCookieAccess, guestToken: headerGuest } = extractHttpTokens(request);

    let participant: ParticipantIdentity | null = null;
    try {
      // Try user JWT from cookie/header/query first, then guest JWT from header/query.
      participant = await resolveOptionalParticipant({
        accessToken: headerOrCookieAccess ?? queryToken,
        guestToken: headerGuest ?? queryToken,
        verifyUserToken: deps.verifyUserToken,
        getUserDisplayName: deps.getUserDisplayName,
        guestAuth: deps.guestAuth,
      });
    } catch {
      participant = null;
    }

    if (!participant) {
      socket.send(
        JSON.stringify({
          type: 'error',
          code: 'UNAUTHORIZED',
          message: new UnauthorizedError('Authentication or guest token required').message,
        }),
      );
      socket.close(4001, 'Unauthorized');
      return;
    }

    deps.roomManager.attachSocketIdentity(socket, participant);
    socket.send(
      JSON.stringify({
        type: 'connected',
        participant: {
          kind: participant.kind,
          id: participant.kind === 'user' ? participant.userId : participant.guestId,
          displayName: participant.displayName,
        },
      }),
    );

    const msgTimestamps: number[] = [];

    socket.on('message', async (rawData: Buffer | ArrayBuffer | Buffer[]) => {
      const now = Date.now();
      while (msgTimestamps.length > 0 && now - msgTimestamps[0]! > 5000) {
        msgTimestamps.shift();
      }
      if (msgTimestamps.length >= 25) {
        socket.send(
          JSON.stringify({
            type: 'error',
            code: 'RATE_LIMITED',
            message: 'Too many messages, slow down.',
          }),
        );
        return;
      }
      msgTimestamps.push(now);

      let parsedJson: unknown;
      try {
        const text = typeof rawData === 'string' ? rawData : rawData.toString();
        parsedJson = JSON.parse(text);
      } catch {
        socket.send(
          JSON.stringify({
            type: 'error',
            code: 'INVALID_JSON',
            message: 'Malformed JSON payload',
          }),
        );
        return;
      }

      const parsed = wsClientMessageSchema.safeParse(parsedJson);
      if (!parsed.success) {
        socket.send(
          JSON.stringify({
            type: 'error',
            code: 'INVALID_MESSAGE',
            message: 'Invalid WebSocket message format',
          }),
        );
        return;
      }

      const msg = parsed.data;
      try {
        switch (msg.type) {
          case 'ping':
            socket.send(JSON.stringify({ type: 'pong', serverNow: Date.now() }));
            break;
          case 'room:join':
            await deps.roomManager.handleJoinRoomSocket(socket, participant, msg.roomCode);
            break;
          case 'room:leave':
            deps.roomManager.handleLeaveRoomSocket(socket, participant, msg.roomCode);
            break;
          case 'queue:join':
            await deps.roomManager.handleJoinQueue(socket, participant, msg.timeControlKey);
            break;
          case 'queue:leave':
            deps.roomManager.handleLeaveQueue(socket, participant);
            break;
          case 'move':
            await deps.roomManager.handleMove(socket, participant, msg);
            break;
          case 'resign':
            await deps.roomManager.handleResign(socket, participant, msg.roomCode);
            break;
          case 'draw:offer':
            await deps.roomManager.handleDrawAction(socket, participant, msg.roomCode, 'offer');
            break;
          case 'draw:accept':
            await deps.roomManager.handleDrawAction(socket, participant, msg.roomCode, 'accept');
            break;
          case 'draw:decline':
            await deps.roomManager.handleDrawAction(socket, participant, msg.roomCode, 'decline');
            break;
          case 'rematch:offer':
            await deps.roomManager.handleRematchAction(socket, participant, msg.roomCode, 'offer');
            break;
          case 'rematch:accept':
            await deps.roomManager.handleRematchAction(socket, participant, msg.roomCode, 'accept');
            break;
        }
      } catch (err) {
        socket.send(
          JSON.stringify({
            type: 'error',
            code: 'INTERNAL_ERROR',
            message: (err as Error)?.message ?? 'Unexpected WebSocket error',
          }),
        );
      }
    });

    socket.on('close', () => {
      deps.roomManager.handleSocketDisconnect(socket);
    });
  });
}
