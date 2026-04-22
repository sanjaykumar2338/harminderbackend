export type SupportedPlatform = 'linkedin' | 'indeed' | 'greenhouse' | 'lever';

export type QueueStatus = 'new' | 'queued' | 'pending' | 'applied' | 'failed' | 'interview' | 'skipped';
export type PriorityTier = 'high' | 'medium' | 'low';
export type AutomationSessionStatus =
  | 'running'
  | 'pause_requested'
  | 'stop_requested'
  | 'paused'
  | 'completed'
  | 'stopped'
  | 'error';
export type AutomationTriggerSource = 'extension' | 'backend';

export interface UserRecord {
  id: string;
  email: string;
  passwordHash: string;
  createdAt: string;
  updatedAt: string;
}

export interface ExperienceProfile {
  totalYears: number | null;
  fallbackYears: number | null;
  useFallbackForSkills: boolean;
}

export interface UserProfile {
  userId: string;
  fullName: string;
  email: string;
  phone: string;
  city: string;
  experience: ExperienceProfile;
  createdAt: string;
  updatedAt: string;
}

export interface DiscoveryPreferences {
  keywords: string[];
  locations: string[];
  employmentTypes: string[];
  experienceLevels: string[];
  skipKeywords: string[];
  remoteOnly: boolean;
  easyApplyOnly: boolean;
}

export interface WorkplacePreferences {
  remote: boolean;
  hybrid: boolean;
  onsite: boolean;
}

export interface QueuePreferences {
  prioritizeEasyApply: boolean;
  targetKeywords: string[];
  targetLocations: string[];
  blockedCompanies: string[];
  dailyLimit: number | null;
}

export interface AutoApplyPreferences {
  enabled: boolean;
  requireManualReview: boolean;
  mode: 'placeholder' | 'manual_review';
  dailyApplicationLimitMin: number | null;
  dailyApplicationLimitMax: number | null;
  dailyApplicationLimitOverrideMin: number | null;
  dailyApplicationLimitOverrideMax: number | null;
  currentDayApplicationTarget: number | null;
  currentDayApplicationTargetDate: string | null;
  interJobDelayMinSec: number | null;
  interJobDelayMaxSec: number | null;
  stepDelayMinMs: number | null;
  stepDelayMaxMs: number | null;
  longPauseFrequencyMinJobs: number | null;
  longPauseFrequencyMaxJobs: number | null;
  longPauseMinSec: number | null;
  longPauseMaxSec: number | null;
}

export interface SchedulerPreferences {
  enabled: boolean;
  timezone: string | null;
  startHour: number | null;
  endHour: number | null;
}

export interface ApplyLimitsPreferences {
  daily: number | null;
  weekly: number | null;
}

export interface ScoringRules {
  keywordWeight: number;
  locationWeight: number;
  experienceWeight: number;
  employmentTypeWeight: number;
  workplaceWeight: number;
  easyApplyWeight: number;
  recencyWeight: number;
}

export interface SubscriptionFlags {
  plan: string | null;
  billingActive: boolean;
  automationUnlocked: boolean;
  analyticsUnlocked: boolean;
}

export interface ExtensionPreferences {
  extensionVersion: string | null;
  autoSyncProfile: boolean;
  lastSyncedAt: string | null;
}

export interface UserSettings {
  userId: string;
  targetJobKeywords: string[];
  preferredLocations: string[];
  workplacePreferences: WorkplacePreferences;
  platformsEnabled: SupportedPlatform[];
  autoApply: AutoApplyPreferences;
  discovery: DiscoveryPreferences;
  queue: QueuePreferences;
  scheduler: SchedulerPreferences;
  applyLimits: ApplyLimitsPreferences;
  scoringRules: ScoringRules;
  subscriptionFlags: SubscriptionFlags;
  extension: ExtensionPreferences;
  createdAt: string;
  updatedAt: string;
}

export interface JobMetadata {
  salaryText?: string | null;
  postedLabel?: string | null;
  sourceLabel?: string | null;
  sourcePlatform?: string | null;
  discoveredAtClient?: string | null;
  [key: string]: unknown;
}

export interface JobRecord {
  id: string;
  userId: string;
  platform: SupportedPlatform;
  sourceJobId: string | null;
  sourceUrl: string;
  title: string;
  company: string;
  location: string;
  workplaceType: string | null;
  employmentType: string | null;
  isEasyApply: boolean;
  descriptionSnippet: string;
  dedupeKey: string;
  metadata: JobMetadata;
  discoveredAt: string;
  updatedAt: string;
}

export interface QueueItem {
  id: string;
  userId: string;
  jobId: string;
  platform: SupportedPlatform;
  title: string;
  company: string;
  location: string;
  url: string;
  easyApply: boolean;
  discoveredAt: string;
  status: QueueStatus;
  priority: number;
  priorityScore: number;
  priorityTier: PriorityTier;
  duplicateKey: string;
  duplicateKeys: string[];
  matchedSignals: string[];
  notes: string | null;
  retryCount: number;
  retryLimit: number;
  attemptCount: number;
  lastAttemptAt: string | null;
  lastFailureAt: string | null;
  lastError: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DiscoveryRunRecord {
  id: string;
  userId: string;
  platform: SupportedPlatform;
  sourceUrl: string | null;
  importedCount: number;
  newJobCount: number;
  duplicateCount: number;
  queuedCount: number;
  filteredCount: number;
  createdAt: string;
}

export interface AutomationSessionRecord {
  id: string;
  userId: string;
  status: AutomationSessionStatus;
  triggerSource: AutomationTriggerSource;
  currentQueueItemId: string | null;
  lastQueueItemId: string | null;
  lastProcessedQueueItemId: string | null;
  maxApplications: number | null;
  processedCount: number;
  appliedCount: number;
  failedCount: number;
  skippedCount: number;
  interviewCount: number;
  lastResultStatus: QueueStatus | null;
  lastMessage: string | null;
  lastError: string | null;
  startedAt: string;
  endedAt: string | null;
  pausedAt: string | null;
  stoppedAt: string | null;
  completedAt: string | null;
  stopReason: string | null;
  lastHeartbeatAt: string | null;
  updatedAt: string;
}

export interface LinkedInJobCandidate {
  sourceJobId?: string | null;
  sourceUrl?: string | null;
  jobUrl?: string | null;
  sourcePlatform?: string | null;
  title: string;
  company: string;
  location?: string | null;
  workplaceType?: string | null;
  employmentType?: string | null;
  isEasyApply?: boolean;
  discoveredAt?: string | null;
  postedTimeText?: string | null;
  descriptionSnippet?: string | null;
  metadata?: JobMetadata;
}

export interface AppDatabase {
  users: UserRecord[];
  profiles: UserProfile[];
  settings: UserSettings[];
  jobs: JobRecord[];
  queueItems: QueueItem[];
  discoveryRuns: DiscoveryRunRecord[];
  automationSessions: AutomationSessionRecord[];
}
