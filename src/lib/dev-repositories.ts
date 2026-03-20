import type {
  AppDatabase,
  DiscoveryRunRecord,
  JobRecord,
  QueueItem,
  UserProfile,
  UserRecord,
  UserSettings
} from '../types/domain';
import type {
  AppRepositories,
  DiscoveryRunRepository,
  JobLookup,
  JobRepository,
  ProfileRepository,
  QueueRepository,
  SettingsRepository,
  UserRepository
} from './repositories';
import { JsonFileStore } from './file-store';

class DevUserRepository implements UserRepository {
  constructor(private readonly store: JsonFileStore<AppDatabase>) {}

  async findById(userId: string) {
    const db = await this.store.read();
    return db.users.find((user) => user.id === userId) || null;
  }

  async findByEmail(email: string) {
    const db = await this.store.read();
    return db.users.find((user) => user.email === email) || null;
  }

  async create(user: UserRecord) {
    return this.store.update((db) => {
      db.users.push(user);
      return user;
    });
  }
}

class DevProfileRepository implements ProfileRepository {
  constructor(private readonly store: JsonFileStore<AppDatabase>) {}

  async getByUserId(userId: string) {
    const db = await this.store.read();
    return db.profiles.find((profile) => profile.userId === userId) || null;
  }

  async upsert(profile: UserProfile) {
    return this.store.update((db) => {
      const index = db.profiles.findIndex((item) => item.userId === profile.userId);
      if (index >= 0) db.profiles[index] = profile;
      else db.profiles.push(profile);
      return profile;
    });
  }
}

class DevSettingsRepository implements SettingsRepository {
  constructor(private readonly store: JsonFileStore<AppDatabase>) {}

  async getByUserId(userId: string) {
    const db = await this.store.read();
    return db.settings.find((settings) => settings.userId === userId) || null;
  }

  async upsert(settings: UserSettings) {
    return this.store.update((db) => {
      const index = db.settings.findIndex((item) => item.userId === settings.userId);
      if (index >= 0) db.settings[index] = settings;
      else db.settings.push(settings);
      return settings;
    });
  }
}

class DevJobRepository implements JobRepository {
  constructor(private readonly store: JsonFileStore<AppDatabase>) {}

  async getById(userId: string, jobId: string) {
    const db = await this.store.read();
    return db.jobs.find((job) => job.userId === userId && job.id === jobId) || null;
  }

  async listByUserId(userId: string, limit = 100) {
    const db = await this.store.read();
    return db.jobs
      .filter((job) => job.userId === userId)
      .sort((left, right) => right.discoveredAt.localeCompare(left.discoveredAt))
      .slice(0, Math.max(limit, 0));
  }

  async findExisting(lookup: JobLookup) {
    const db = await this.store.read();
    return (
      db.jobs.find((job) => {
        if (job.userId !== lookup.userId || job.platform !== lookup.platform) return false;
        if (lookup.sourceJobId && job.sourceJobId && lookup.sourceJobId === job.sourceJobId) return true;
        if (lookup.sourceUrl && job.sourceUrl && lookup.sourceUrl === job.sourceUrl) return true;
        if (lookup.dedupeKey && job.dedupeKey === lookup.dedupeKey) return true;
        return false;
      }) || null
    );
  }

  async create(job: JobRecord) {
    return this.store.update((db) => {
      db.jobs.push(job);
      return job;
    });
  }

  async update(job: JobRecord) {
    return this.store.update((db) => {
      const index = db.jobs.findIndex((item) => item.id === job.id && item.userId === job.userId);
      if (index < 0) throw new Error(`Job ${job.id} not found`);
      db.jobs[index] = job;
      return job;
    });
  }
}

class DevQueueRepository implements QueueRepository {
  constructor(private readonly store: JsonFileStore<AppDatabase>) {}

  async listByUserId(userId: string) {
    const db = await this.store.read();
    return db.queueItems.filter((item) => item.userId === userId);
  }

  async getById(userId: string, queueItemId: string) {
    const db = await this.store.read();
    return db.queueItems.find((item) => item.userId === userId && item.id === queueItemId) || null;
  }

  async findByJobId(userId: string, jobId: string) {
    const db = await this.store.read();
    return db.queueItems.find((item) => item.userId === userId && item.jobId === jobId) || null;
  }

  async create(item: QueueItem) {
    return this.store.update((db) => {
      db.queueItems.push(item);
      return item;
    });
  }

  async update(item: QueueItem) {
    return this.store.update((db) => {
      const index = db.queueItems.findIndex((entry) => entry.id === item.id && entry.userId === item.userId);
      if (index < 0) throw new Error(`Queue item ${item.id} not found`);
      db.queueItems[index] = item;
      return item;
    });
  }
}

class DevDiscoveryRunRepository implements DiscoveryRunRepository {
  constructor(private readonly store: JsonFileStore<AppDatabase>) {}

  async listByUserId(userId: string, limit = 20) {
    const db = await this.store.read();
    return db.discoveryRuns
      .filter((run) => run.userId === userId)
      .sort((left, right) => right.createdAt.localeCompare(left.createdAt))
      .slice(0, Math.max(limit, 0));
  }

  async create(run: DiscoveryRunRecord) {
    return this.store.update((db) => {
      db.discoveryRuns.push(run);
      return run;
    });
  }
}

export const createDevRepositories = (store: JsonFileStore<AppDatabase>): AppRepositories => ({
  users: new DevUserRepository(store),
  profiles: new DevProfileRepository(store),
  settings: new DevSettingsRepository(store),
  jobs: new DevJobRepository(store),
  queue: new DevQueueRepository(store),
  discoveryRuns: new DevDiscoveryRunRepository(store)
});
