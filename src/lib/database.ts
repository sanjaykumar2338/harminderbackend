import type { AppDatabase } from '../types/domain';

export const createEmptyDatabase = (): AppDatabase => ({
  users: [],
  profiles: [],
  settings: [],
  jobs: [],
  queueItems: [],
  discoveryRuns: [],
  automationSessions: []
});
