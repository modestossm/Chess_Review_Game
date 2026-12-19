import type { BasicGameReview } from '@chess/review-core';
import type { FastifyInstance, preHandlerHookHandler } from 'fastify';
import { z } from 'zod';
import { requireAuthUser } from '../../shared/auth.js';
import {
  basicGameReviewSchema,
  sharedAiReportSchema,
  type ReviewService,
} from './service.js';

const gameIdParamsSchema = z.object({
  gameId: z.string().uuid(),
});

const shareBodySchema = z.object({
  isPublic: z.boolean(),
  aiReport: sharedAiReportSchema.nullable().optional(),
});

const shareParamsSchema = z.object({
  shareId: z.string().min(6).max(64),
});

export function registerReviewRoutes(
  app: FastifyInstance,
  service: ReviewService,
  authenticate: preHandlerHookHandler,
): void {
  app.put('/api/games/:gameId/review', { preHandler: [authenticate] }, async (request, reply) => {
    const authUser = requireAuthUser(request);
    const params = gameIdParamsSchema.parse(request.params);
    const parsed = basicGameReviewSchema.parse(request.body) as unknown as BasicGameReview;
    const review = await service.saveReview(authUser.id, params.gameId, parsed);
    return reply.status(200).send({ review });
  });

  app.get('/api/games/:gameId/review', { preHandler: [authenticate] }, async (request, reply) => {
    const authUser = requireAuthUser(request);
    const params = gameIdParamsSchema.parse(request.params);
    const review = await service.getReview(authUser.id, params.gameId);
    return reply.status(200).send({ review });
  });

  app.post(
    '/api/games/:gameId/review/share',
    { preHandler: [authenticate] },
    async (request, reply) => {
      const authUser = requireAuthUser(request);
      const params = gameIdParamsSchema.parse(request.params);
      const body = shareBodySchema.parse(request.body);
      const share = await service.setShare(
        authUser.id,
        params.gameId,
        body.isPublic,
        body.aiReport,
      );
      return reply.status(200).send(share);
    },
  );

  app.get('/api/reviews/shared/:shareId', async (request, reply) => {
    const params = shareParamsSchema.parse(request.params);
    const shared = await service.getSharedReview(params.shareId);
    return reply.status(200).send(shared);
  });
}
