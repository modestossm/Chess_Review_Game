import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import { z } from 'zod';
import { requireAuthUser } from '../../shared/auth.js';
import type { GamesService } from './service.js';

const createGameSchema = z.object({
  clientId: z.string().min(1).max(120).optional(),
  white: z.string().trim().min(1).max(100),
  black: z.string().trim().min(1).max(100),
  result: z.enum(['1-0', '0-1', '1/2-1/2', '*']),
  pgn: z.string().min(1).max(200_000),
  startingFen: z.string().min(1).max(150),
  finalFen: z.string().min(1).max(150),
  mode: z.string().trim().min(1).max(40),
  source: z.enum(['local', 'lichess', 'chesscom', 'online']).optional(),
  humanColor: z.enum(['w', 'b']).nullable().optional(),
  botElo: z.number().int().min(100).max(4000).nullable().optional(),
  isFavorite: z.boolean().optional(),
  playedAt: z.string().optional(),
});

const importBatchSchema = z.object({
  games: z.array(createGameSchema).max(100),
});

const listGamesQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).default(0),
  mode: z.string().min(1).max(40).optional(),
  favoritesOnly: z
    .union([z.boolean(), z.enum(['true', 'false', '1', '0'])])
    .transform((value) => value === true || value === 'true' || value === '1')
    .optional(),
});

const setFavoriteSchema = z.object({
  isFavorite: z.boolean(),
});

const gameIdParamsSchema = z.object({
  id: z.string().uuid(),
});

export function registerGamesRoutes(
  app: FastifyInstance,
  service: GamesService,
  authenticate: preHandlerHookHandler,
): void {
  app.post('/api/games', { preHandler: [authenticate] }, async (request, reply) => {
    const authUser = requireAuthUser(request);
    const body = createGameSchema.parse(request.body);
    const { game, created } = await service.createGame(authUser.id, body);
    return reply.status(created ? 201 : 200).send({ game });
  });

  app.post('/api/games/import-batch', { preHandler: [authenticate] }, async (request, reply) => {
    const authUser = requireAuthUser(request);
    const body = importBatchSchema.parse(request.body);
    const result = await service.importBatch(authUser.id, body.games);
    return reply.status(200).send(result);
  });

  app.get('/api/games', { preHandler: [authenticate] }, async (request, reply) => {
    const authUser = requireAuthUser(request);
    const query = listGamesQuerySchema.parse(request.query);
    const result = await service.listGames(authUser.id, query);
    return reply.status(200).send(result);
  });

  app.get('/api/games/:id', { preHandler: [authenticate] }, async (request, reply) => {
    const authUser = requireAuthUser(request);
    const params = gameIdParamsSchema.parse(request.params);
    const game = await service.getGame(authUser.id, params.id);
    return reply.status(200).send({ game });
  });

  app.patch('/api/games/:id/favorite', { preHandler: [authenticate] }, async (request, reply) => {
    const authUser = requireAuthUser(request);
    const params = gameIdParamsSchema.parse(request.params);
    const body = setFavoriteSchema.parse(request.body);
    const result = await service.setFavorite(authUser.id, params.id, body.isFavorite);
    return reply.status(200).send(result);
  });

  app.delete('/api/games/:id', { preHandler: [authenticate] }, async (request, reply) => {
    const authUser = requireAuthUser(request);
    const params = gameIdParamsSchema.parse(request.params);
    await service.deleteGame(authUser.id, params.id);
    return reply.status(204).send();
  });

  app.get('/api/stats', { preHandler: [authenticate] }, async (request, reply) => {
    const authUser = requireAuthUser(request);
    const stats = await service.getStats(authUser.id);
    return reply.status(200).send({ stats });
  });
}
