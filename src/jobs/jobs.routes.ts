import { Router } from 'express';
import type { RequestHandler } from 'express';

import type { AppServices } from '../lib/app-context';
import { createJobsController } from './jobs.controller';

export const createJobsRouter = (services: AppServices, requireAuth: RequestHandler) => {
  const router = Router();
  const controller = createJobsController(services.jobs, services.discovery);

  router.post('/discovered', requireAuth, controller.discoverJobs);
  router.get('/', requireAuth, controller.listJobs);
  router.get('/:jobId', requireAuth, controller.getJob);

  return router;
};
