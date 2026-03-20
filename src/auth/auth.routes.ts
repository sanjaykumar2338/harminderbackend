import { Router } from 'express';

import { createAuthController } from './auth.controller';
import type { AppServices } from '../lib/app-context';
import type { RequestHandler } from 'express';

export const createAuthRouter = (services: AppServices, requireAuth: RequestHandler) => {
  const router = Router();
  const controller = createAuthController(services.auth);

  router.post('/register', controller.register);
  router.post('/login', controller.login);
  router.get('/me', requireAuth, controller.me);

  return router;
};
