import type {
  AppDatabase,
  AutomationSessionRecord,
  DiscoveryRunRecord,
  JobRecord,
  QueueItem,
  UserProfile,
  UserRecord,
  UserSettings
} from '../types/domain';
import type {
  AppRepositories,
  AutomationSessionRepository,
  DiscoveryRunRepository,
  JobLookup,
  JobRepository,
  ProfileRepository,
  QueueRepository,
  SettingsRepository,
  UserRepository
} from './repositories';
import { JsonFileStore } from './file-store';
import { buildLinkedInDuplicateAliases } from '../jobs/job-normalization';
import type { AutomationSessionStatus } from '../types/domain';

const ACTIVE_AUTOMATION_STATUSES = new Set<AutomationSessionStatus>([
  'running',
  'pause_requested',
  'stop_requested',
  'paused'
]);

const readArrayField = <T>(db: AppDatabase, key: keyof AppDatabase): T[] => {
  const value = (db as unknown as Record<string, unknown>)[key];
  return Array.isArray(value) ? (value as T[]) : [];
};

const ensureArrayField = <T>(db: AppDatabase, key: keyof AppDatabase): T[] => {
  const record = db as unknown as Record<string, unknown>;
  const value = record[key];
  if (Array.isArray(value)) return value as T[];
  const next: T[] = [];
  record[key] = next;
  return next;
};

class DevUserRepository implements UserRepository {
  constructor(private readonly store: JsonFileStore<AppDatabase>) {}

  async findById(userId: string) {
    const db = await this.store.read();
    return readArrayField<UserRecord>(db, 'users').find((user) => user.id === userId) || null;
  }

  async findByEmail(email: string) {
    const db = await this.store.read();
    return readArrayField<UserRecord>(db, 'users').find((user) => user.email === email) || null;
  }

  async create(user: UserRecord) {
    return this.store.update((db) => {
      ensureArrayField<UserRecord>(db, 'users').push(user);
      return user;
    });
  }
}

class DevProfileRepository implements ProfileRepository {
  constructor(private readonly store: JsonFileStore<AppDatabase>) {}

  async getByUserId(userId: string) {
    const db = await this.store.read();
    return readArrayField<UserProfile>(db, 'profiles').find((profile) => profile.userId === userId) || null;
  }

  async upsert(profile: UserProfile) {
    return this.store.update((db) => {
      const profiles = ensureArrayField<UserProfile>(db, 'profiles');
      const index = profiles.findIndex((item) => item.userId === profile.userId);
      if (index >= 0) profiles[index] = profile;
      else profiles.push(profile);
      return profile;
    });
  }
}

class DevSettingsRepository implements SettingsRepository {
  constructor(private readonly store: JsonFileStore<AppDatabase>) {}

  async getByUserId(userId: string) {
    const db = await this.store.read();
    return readArrayField<UserSettings>(db, 'settings').find((settings) => settings.userId === userId) || null;
  }

  async upsert(settings: UserSettings) {
    return this.store.update((db) => {
      const settingsList = ensureArrayField<UserSettings>(db, 'settings');
      const index = settingsList.findIndex((item) => item.userId === settings.userId);
      if (index >= 0) settingsList[index] = settings;
      else settingsList.push(settings);
      return settings;
    });
  }
}

class DevJobRepository implements JobRepository {
  constructor(private readonly store: JsonFileStore<AppDatabase>) {}

  async getById(userId: string, jobId: string) {
    const db = await this.store.read();
    return readArrayField<JobRecord>(db, 'jobs').find((job) => job.userId === userId && job.id === jobId) || null;
  }

  async listByUserId(userId: string, limit = 100) {
    const db = await this.store.read();
    return readArrayField<JobRecord>(db, 'jobs')
      .filter((job) => job.userId === userId)
      .sort((left, right) => right.discoveredAt.localeCompare(left.discoveredAt))
      .slice(0, Math.max(limit, 0));
  }

  async findExisting(lookup: JobLookup) {
    const db = await this.store.read();
    const lookupKeys = new Set(
      [
        lookup.dedupeKey || null,
        ...(Array.isArray(lookup.dedupeKeys) ? lookup.dedupeKeys : [])
      ]
        .map((value) => (value || '').toString().trim())
        .filter(Boolean)
    );
    return (
      readArrayField<JobRecord>(db, 'jobs').find((job) => {
        if (job.userId !== lookup.userId || job.platform !== lookup.platform) return false;
        if (lookup.sourceJobId && job.sourceJobId && lookup.sourceJobId === job.sourceJobId) return true;
        if (lookup.sourceUrl && job.sourceUrl && lookup.sourceUrl === job.sourceUrl) return true;
        if (lookupKeys.size) {
          const jobKeys = buildLinkedInDuplicateAliases({
            sourceJobId: job.sourceJobId,
            sourceUrl: job.sourceUrl,
            title: job.title,
            company: job.company,
            location: job.location
          });
          if (jobKeys.some((key) => lookupKeys.has(key))) return true;
        }
        return false;
      }) || null
    );
  }

  async create(job: JobRecord) {
    return this.store.update((db) => {
      ensureArrayField<JobRecord>(db, 'jobs').push(job);
      return job;
    });
  }

  async update(job: JobRecord) {
    return this.store.update((db) => {
      const jobs = ensureArrayField<JobRecord>(db, 'jobs');
      const index = jobs.findIndex((item) => item.id === job.id && item.userId === job.userId);
      if (index < 0) throw new Error(`Job ${job.id} not found`);
      jobs[index] = job;
      return job;
    });
  }
}

class DevQueueRepository implements QueueRepository {
  constructor(private readonly store: JsonFileStore<AppDatabase>) {}

  async listByUserId(userId: string) {
    const db = await this.store.read();
    return readArrayField<QueueItem>(db, 'queueItems').filter((item) => item.userId === userId);
  }

  async getById(userId: string, queueItemId: string) {
    const db = await this.store.read();
    return readArrayField<QueueItem>(db, 'queueItems').find(
      (item) => item.userId === userId && item.id === queueItemId
    ) || null;
  }

  async findByJobId(userId: string, jobId: string) {
    const db = await this.store.read();
    return readArrayField<QueueItem>(db, 'queueItems').find(
      (item) => item.userId === userId && item.jobId === jobId
    ) || null;
  }

  async create(item: QueueItem) {
    return this.store.update((db) => {
      ensureArrayField<QueueItem>(db, 'queueItems').push(item);
      return item;
    });
  }

  async update(item: QueueItem) {
    return this.store.update((db) => {
      const queueItems = ensureArrayField<QueueItem>(db, 'queueItems');
      const index = queueItems.findIndex((entry) => entry.id === item.id && entry.userId === item.userId);
      if (index < 0) throw new Error(`Queue item ${item.id} not found`);
      queueItems[index] = item;
      return item;
    });
  }
}

class DevDiscoveryRunRepository implements DiscoveryRunRepository {
  constructor(private readonly store: JsonFileStore<AppDatabase>) {}

  async listByUserId(userId: string, limit = 20) {
    const db = await this.store.read();
    return readArrayField<DiscoveryRunRecord>(db, 'discoveryRuns')
      .filter((run) => run.userId === userId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .slice(0, Math.max(limit, 0));
  }

  async create(run: DiscoveryRunRecord) {
    return this.store.update((db) => {
      ensureArrayField<DiscoveryRunRecord>(db, 'discoveryRuns').push(run);
      return run;
    });
  }
}

class DevAutomationSessionRepository implements AutomationSessionRepository {
  constructor(private readonly store: JsonFileStore<AppDatabase>) {}

  async listByUserId(userId: string, limit = 20) {
    const db = await this.store.read();
    return readArrayField<AutomationSessionRecord>(db, 'automationSessions')
      .filter((session) => session.userId === userId)
      .sort((left, right) => right.updatedAt.localeCompare(left.updatedAt))
      .slice(0, Math.max(limit, 0));
  }

  async getById(userId: string, sessionId: string) {
    const db = await this.store.read();
    return (
      readArrayField<AutomationSessionRecord>(db, 'automationSessions').find(
        (session) => session.userId === userId && session.id === sessionId
      ) || null
    );
  }

  async getActiveByUserId(userId: string) {
    const sessions = await this.listByUserId(userId, 100);
    return sessions.find((session) => ACTIVE_AUTOMATION_STATUSES.has(session.status)) || null;
  }

  async create(session: AutomationSessionRecord) {
    return this.store.update((db) => {
      ensureArrayField<AutomationSessionRecord>(db, 'automationSessions').push(session);
      return session;
    });
  }

  async update(session: AutomationSessionRecord) {
    return this.store.update((db) => {
      const automationSessions = ensureArrayField<AutomationSessionRecord>(db, 'automationSessions');
      const index = automationSessions.findIndex(
        (entry) => entry.id === session.id && entry.userId === session.userId
      );
      if (index < 0) throw new Error(`Automation session ${session.id} not found`);
      automationSessions[index] = session;
      return session;
    });
  }
}

export const createDevRepositories = (store: JsonFileStore<AppDatabase>): AppRepositories => ({
  users: new DevUserRepository(store),
  profiles: new DevProfileRepository(store),
  settings: new DevSettingsRepository(store),
  jobs: new DevJobRepository(store),
  queue: new DevQueueRepository(store),
  discoveryRuns: new DevDiscoveryRunRepository(store),
  automationSessions: new DevAutomationSessionRepository(store)
});
