import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import { z } from 'zod';
import { requireAuthUser } from '../../shared/auth.js';
import type { RankingService } from './service.js';

const leaderboardQuerySchema = z.object({
  category: z.enum(['bullet', 'blitz', 'rapid']).default('blitz'),
  limit: z.coerce.number().int().min(1).max(50).default(20),
});

export function registerRankingRoutes(
  app: FastifyInstance,
  service: RankingService,
  authenticate: preHandlerHookHandler,
): void {
  app.get('/api/ranking/me', { preHandler: [authenticate] }, async (request, reply) => {
    const authUser = requireAuthUser(request);
    const data = await service.getUserRatings(authUser.id);
    return reply.status(200).send(data);
  });

  app.get('/api/ranking/leaderboard', async (request, reply) => {
    const query = leaderboardQuerySchema.parse(request.query);
    const entries = await service.getLeaderboard(query.category, query.limit);
    return reply.status(200).send({ category: query.category, entries });
  });
}
