import { Router } from 'express';
import type { RequestHandler } from 'express';

import type { AppServices } from '../lib/app-context';
import { createUsersController } from './users.controller';

export const createUsersRouter = (services: AppServices, requireAuth: RequestHandler) => {
  const router = Router();
  const controller = createUsersController(services.users);

  router.get('/', requireAuth, controller.getProfile);
  router.put('/', requireAuth, controller.updateProfile);

  return router;
};
