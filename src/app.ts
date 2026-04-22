import cors from 'cors';
import express from 'express';

import type { AppContext } from './lib/app-context';
import { createAuthRouter } from './auth/auth.routes';
import { createUsersRouter } from './users/users.routes';
import { createSettingsRouter } from './settings/settings.routes';
import { createJobsRouter } from './jobs/jobs.routes';
import { createQueueRouter } from './queue/queue.routes';
import { createDiscoveryRouter } from './discovery/discovery.routes';
import { createAutomationRouter } from './automation/automation.routes';
import { createRequireAuth } from './middleware/auth';
import { notFoundHandler } from './middleware/not-found';
import { errorHandler } from './middleware/error-handler';

const buildCorsOrigin = (raw: string) => {
  if (!raw || raw === '*') return true;
  return raw
    .split(',')
    .map((value) => value.trim())
    .filter(Boolean);
};

export const createApp = (context: AppContext) => {
  const app = express();
  const requireAuth = createRequireAuth(context.config);

  app.disable('x-powered-by');
  app.use(
    cors({
      origin: buildCorsOrigin(context.config.corsOrigin),
      credentials: false
    })
  );
  app.use(express.json({ limit: '2mb' }));

  app.get('/health', (_req, res) => {
    res.json({
      status: 'ok',
      name: 'ApplyMaster AI backend',
      timestamp: new Date().toISOString()
    });
  });

  app.use('/auth', createAuthRouter(context.services, requireAuth));
  app.use('/profile', createUsersRouter(context.services, requireAuth));
  app.use('/settings', createSettingsRouter(context.services, requireAuth));
  app.use('/jobs', createJobsRouter(context.services, requireAuth));
  app.use('/queue', createQueueRouter(context.services, requireAuth));
  app.use('/automation', createAutomationRouter(context.services, requireAuth));
  app.use('/api/auth', createAuthRouter(context.services, requireAuth));
  app.use('/api/profile', createUsersRouter(context.services, requireAuth));
  app.use('/api/users/profile', createUsersRouter(context.services, requireAuth));
  app.use('/api/settings', createSettingsRouter(context.services, requireAuth));
  app.use('/api/jobs', createJobsRouter(context.services, requireAuth));
  app.use('/api/queue', createQueueRouter(context.services, requireAuth));
  app.use('/api/automation', createAutomationRouter(context.services, requireAuth));
  app.use('/api/discovery', createDiscoveryRouter(context.services, requireAuth));

  app.use(notFoundHandler);
  app.use(errorHandler);

  return app;
};
