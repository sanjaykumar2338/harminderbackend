import { Router } from 'express';
import type { RequestHandler } from 'express';

import type { AppServices } from '../lib/app-context';
import { createSettingsController } from './settings.controller';

export const createSettingsRouter = (services: AppServices, requireAuth: RequestHandler) => {
  const router = Router();
  const controller = createSettingsController(services.settings, services.queue);

  router.get('/', requireAuth, controller.getSettings);
  router.put('/', requireAuth, controller.updateSettings);

  return router;
};
