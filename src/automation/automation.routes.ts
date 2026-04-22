import { Router } from 'express';
import type { RequestHandler } from 'express';

import type { AppServices } from '../lib/app-context';
import { createAutomationController } from './automation.controller';

export const createAutomationRouter = (services: AppServices, requireAuth: RequestHandler) => {
  const router = Router();
  const controller = createAutomationController(services.automation);

  router.get('/session', requireAuth, controller.getActiveSession);
  router.get('/report', requireAuth, controller.getSessionReport);
  router.post('/session/start', requireAuth, controller.startSession);
  router.post('/session/pause', requireAuth, controller.pauseSession);
  router.post('/session/resume', requireAuth, controller.resumeSession);
  router.post('/session/stop', requireAuth, controller.stopSession);
  router.post('/session/heartbeat', requireAuth, controller.heartbeatSession);
  router.post('/session/claim-next', requireAuth, controller.claimNextSessionQueueItem);

  return router;
};
