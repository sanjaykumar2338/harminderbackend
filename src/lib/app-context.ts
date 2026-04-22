import type { AppConfig } from '../config';
import { createEmptyDatabase } from './database';
import { createDevRepositories } from './dev-repositories';
import { JsonFileStore } from './file-store';
import type { AppDatabase } from '../types/domain';
import type { AppRepositories } from './repositories';
import { AuthService } from '../auth/auth.service';
import { UsersService } from '../users/users.service';
import { SettingsService } from '../settings/settings.service';
import { JobsService } from '../jobs/jobs.service';
import { QueueService } from '../queue/queue.service';
import { DiscoveryService } from '../discovery/discovery.service';
import { AutomationService } from '../automation/automation.service';

export interface AppServices {
  auth: AuthService;
  users: UsersService;
  settings: SettingsService;
  jobs: JobsService;
  queue: QueueService;
  discovery: DiscoveryService;
  automation: AutomationService;
}

export interface AppContext {
  config: AppConfig;
  store: JsonFileStore<AppDatabase>;
  repositories: AppRepositories;
  services: AppServices;
}

export const createAppContext = (config: AppConfig): AppContext => {
  const store = new JsonFileStore<AppDatabase>(config.dataFilePath, createEmptyDatabase);
  const repositories = createDevRepositories(store);

  const users = new UsersService(repositories.users, repositories.profiles);
  const settings = new SettingsService(repositories.users, repositories.settings);
  const queue = new QueueService(repositories.jobs, repositories.queue, repositories.profiles, settings);
  const jobs = new JobsService(repositories.jobs, repositories.queue);
  const discovery = new DiscoveryService(repositories.jobs, repositories.discoveryRuns, settings, queue);
  const automation = new AutomationService(repositories.automationSessions, repositories.queue, settings, queue);
  const auth = new AuthService(config, repositories.users, repositories.profiles, repositories.settings);

  return {
    config,
    store,
    repositories,
    services: {
      auth,
      users,
      settings,
      jobs,
      queue,
      discovery,
      automation
    }
  };
};
