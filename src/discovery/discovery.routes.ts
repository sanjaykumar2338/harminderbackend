import { Router } from 'express';
import type { RequestHandler } from 'express';

import type { AppServices } from '../lib/app-context';
import { createDiscoveryController } from './discovery.controller';

export const createDiscoveryRouter = (services: AppServices, requireAuth: RequestHandler) => {
  const router = Router();
  const controller = createDiscoveryController(services.discovery);

  router.post('/linkedin/import', requireAuth, controller.importLinkedInJobs);
  router.get('/runs', requireAuth, controller.listRuns);

  return router;
};
