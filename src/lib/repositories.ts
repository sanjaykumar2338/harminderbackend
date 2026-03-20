import type {
  DiscoveryRunRecord,
  JobRecord,
  QueueItem,
  UserProfile,
  UserRecord,
  UserSettings
} from '../types/domain';

export interface UserRepository {
  findById(userId: string): Promise<UserRecord | null>;
  findByEmail(email: string): Promise<UserRecord | null>;
  create(user: UserRecord): Promise<UserRecord>;
}

export interface ProfileRepository {
  getByUserId(userId: string): Promise<UserProfile | null>;
  upsert(profile: UserProfile): Promise<UserProfile>;
}

export interface SettingsRepository {
  getByUserId(userId: string): Promise<UserSettings | null>;
  upsert(settings: UserSettings): Promise<UserSettings>;
}

export interface JobLookup {
  userId: string;
  platform: JobRecord['platform'];
  sourceJobId?: string | null;
  sourceUrl?: string | null;
  dedupeKey?: string | null;
}

export interface JobRepository {
  getById(userId: string, jobId: string): Promise<JobRecord | null>;
  listByUserId(userId: string, limit?: number): Promise<JobRecord[]>;
  findExisting(lookup: JobLookup): Promise<JobRecord | null>;
  create(job: JobRecord): Promise<JobRecord>;
  update(job: JobRecord): Promise<JobRecord>;
}

export interface QueueRepository {
  listByUserId(userId: string): Promise<QueueItem[]>;
  getById(userId: string, queueItemId: string): Promise<QueueItem | null>;
  findByJobId(userId: string, jobId: string): Promise<QueueItem | null>;
  create(item: QueueItem): Promise<QueueItem>;
  update(item: QueueItem): Promise<QueueItem>;
}

export interface DiscoveryRunRepository {
  listByUserId(userId: string, limit?: number): Promise<DiscoveryRunRecord[]>;
  create(run: DiscoveryRunRecord): Promise<DiscoveryRunRecord>;
}

export interface AppRepositories {
  users: UserRepository;
  profiles: ProfileRepository;
  settings: SettingsRepository;
  jobs: JobRepository;
  queue: QueueRepository;
  discoveryRuns: DiscoveryRunRepository;
}
