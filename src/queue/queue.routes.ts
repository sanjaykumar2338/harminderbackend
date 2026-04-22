import { Router } from 'express';
import type { RequestHandler } from 'express';

import type { AppServices } from '../lib/app-context';
import { createQueueController } from './queue.controller';

export const createQueueRouter = (services: AppServices, requireAuth: RequestHandler) => {
  const router = Router();
  const controller = createQueueController(services.queue, services.automation);

  router.get('/', requireAuth, controller.listQueue);
  router.get('/summary', requireAuth, controller.getSummary);
  router.post('/refresh', requireAuth, controller.refreshQueue);
  router.post('/prioritize', requireAuth, controller.prioritizeQueue);
  router.post('/sync-application', requireAuth, controller.syncApplication);
  router.patch('/:queueItemId', requireAuth, controller.updateQueueItemStatus);
  router.patch('/:queueItemId/status', requireAuth, controller.updateQueueItemStatus);

  return router;
};
