import type { JobRecord, QueueItem, QueueStatus, UserProfile, UserSettings } from '../types/domain';
import { HttpError } from '../lib/errors';
import { createId } from '../lib/ids';
import { nowIso } from '../lib/time';
import type { JobRepository, ProfileRepository, QueueRepository } from '../lib/repositories';
import type { SettingsService } from '../settings/settings.service';
import { calculateQueuePriority } from './queue-priority.service';
import {
  buildLinkedInDuplicateAliases,
  createLinkedInJobRecord,
  mergeLinkedInJobRecord
} from '../jobs/job-normalization';

interface QueueListOptions {
  status?: QueueStatus;
  limit?: number;
}

interface QueuePrioritizeOptions {
  includeStatuses?: QueueStatus[];
}

type QueueUpdateMode = 'discover' | 'reprioritize' | 'status_sync';

interface QueueRefreshStats {
  scannedJobs: number;
  seededQueueItems: number;
  eligibleNewCount: number;
  promotedCount: number;
  duplicateBlockedCount: number;
  skippedCount: number;
  preservedCount: number;
}

interface SyncApplicationInput {
  queueItemId?: string;
  sessionId?: string;
  jobId?: string;
  sourceJobId?: string;
  sourceUrl?: string;
  title: string;
  company: string;
  location?: string;
  workplaceType?: string;
  employmentType?: string;
  isEasyApply?: boolean;
  descriptionSnippet?: string;
  notes?: string | null;
  status: Extract<QueueStatus, 'pending' | 'applied' | 'skipped' | 'failed' | 'interview'>;
}

const DEFAULT_RETRY_LIMIT = 3;
const FINAL_QUEUE_STATUSES: QueueStatus[] = ['applied', 'failed', 'interview', 'skipped'];

const buildListStatusRank = (status: QueueStatus) => {
  const rank: Record<QueueStatus, number> = {
    queued: 0,
    pending: 1,
    new: 2,
    interview: 3,
    applied: 4,
    failed: 5,
    skipped: 6
  };
  return rank[status];
};

const buildDuplicateStatusRank = (status: QueueStatus) => {
  const rank: Record<QueueStatus, number> = {
    applied: 0,
    interview: 1,
    pending: 2,
    queued: 3,
    new: 4,
    failed: 5,
    skipped: 6
  };
  return rank[status];
};

export const sortQueueItems = (items: QueueItem[]) =>
  [...items].sort((left, right) => {
    const statusDiff = buildListStatusRank(left.status) - buildListStatusRank(right.status);
    if (statusDiff !== 0) return statusDiff;
    if (right.priorityScore !== left.priorityScore) return right.priorityScore - left.priorityScore;
    if ((right.retryCount || 0) !== (left.retryCount || 0)) return (left.retryCount || 0) - (right.retryCount || 0);
    if (right.discoveredAt !== left.discoveredAt) return right.discoveredAt.localeCompare(left.discoveredAt);
    if (right.updatedAt !== left.updatedAt) return right.updatedAt.localeCompare(left.updatedAt);
    return left.id.localeCompare(right.id);
  });

const sortDuplicateCandidates = (items: QueueItem[]) =>
  [...items].sort((left, right) => {
    const statusDiff = buildDuplicateStatusRank(left.status) - buildDuplicateStatusRank(right.status);
    if (statusDiff !== 0) return statusDiff;
    if (right.priorityScore !== left.priorityScore) return right.priorityScore - left.priorityScore;
    if (left.createdAt !== right.createdAt) return left.createdAt.localeCompare(right.createdAt);
    return left.id.localeCompare(right.id);
  });

export class QueueService {
  constructor(
    private readonly jobs: JobRepository,
    private readonly queue: QueueRepository,
    private readonly profiles: ProfileRepository,
    private readonly settingsService: SettingsService
  ) {}

  private getDuplicateKeysForJob(job: JobRecord) {
    return buildLinkedInDuplicateAliases({
      sourceJobId: job.sourceJobId,
      sourceUrl: job.sourceUrl,
      title: job.title,
      company: job.company,
      location: job.location
    });
  }

  private getDuplicateKeysForQueueItem(item: QueueItem) {
    const seen = new Set<string>();
    return [
      ...(Array.isArray(item.duplicateKeys) ? item.duplicateKeys : []),
      item.duplicateKey,
      ...buildLinkedInDuplicateAliases({
        sourceUrl: item.url,
        title: item.title,
        company: item.company,
        location: item.location
      })
    ].filter((value) => {
      const key = (value || '').toString().trim();
      if (!key || seen.has(key)) return false;
      seen.add(key);
      return true;
    });
  }

  private findDuplicateOwner(queueItems: QueueItem[], targetKeys: string[], excludedId?: string | null) {
    const lookup = new Set(targetKeys.map((value) => value.trim()).filter(Boolean));
    if (!lookup.size) return null;
    return (
      sortDuplicateCandidates(queueItems).find((item) => {
        if (excludedId && item.id === excludedId) return false;
        const itemKeys = this.getDuplicateKeysForQueueItem(item);
        return itemKeys.some((key) => lookup.has(key));
      }) || null
    );
  }

  private buildQueueItemSnapshot(
    userId: string,
    job: JobRecord,
    status: QueueStatus,
    settings: UserSettings,
    profile: UserProfile | null,
    notes: string | null,
    existing?: QueueItem | null
  ): QueueItem {
    const stamp = nowIso();
    const priority = calculateQueuePriority(job, settings, profile);
    const duplicateKeys = this.getDuplicateKeysForJob(job);
    const priorityScore = priority.filteredReason ? 0 : priority.score;
    return {
      id: existing?.id || createId('queue'),
      userId,
      jobId: job.id,
      platform: job.platform,
      title: job.title,
      company: job.company,
      location: job.location,
      url: job.sourceUrl,
      easyApply: job.isEasyApply,
      discoveredAt: job.discoveredAt,
      status,
      priority: priorityScore,
      priorityScore,
      priorityTier: priority.filteredReason ? 'low' : priority.tier,
      duplicateKey: duplicateKeys[0] || job.dedupeKey,
      duplicateKeys,
      matchedSignals: priority.filteredReason ? [] : priority.matchedSignals,
      notes,
      retryCount: existing?.retryCount || 0,
      retryLimit: existing?.retryLimit || DEFAULT_RETRY_LIMIT,
      attemptCount: existing?.attemptCount || 0,
      lastAttemptAt: existing?.lastAttemptAt || null,
      lastFailureAt: existing?.lastFailureAt || null,
      lastError: existing?.lastError || null,
      createdAt: existing?.createdAt || stamp,
      updatedAt: stamp
    };
  }

  private async persistQueueSnapshot(
    userId: string,
    job: JobRecord,
    settings: UserSettings,
    profile: UserProfile | null,
    existingQueueItem: QueueItem | null,
    mode: QueueUpdateMode,
    requestedStatus?: QueueStatus,
    notes?: string | null
  ) {
    const priority = calculateQueuePriority(job, settings, profile);
    const currentStatus = existingQueueItem?.status || 'new';
    const nextStatus = requestedStatus
      ? requestedStatus
      : this.resolveNextStatus(currentStatus, !!priority.filteredReason, mode, !!existingQueueItem);
    const nextNotes =
      notes !== undefined
        ? notes
        : priority.filteredReason
          ? priority.filteredReason
          : existingQueueItem?.notes || null;

    const snapshot = this.buildQueueItemSnapshot(
      userId,
      job,
      nextStatus,
      settings,
      profile,
      nextNotes,
      existingQueueItem
    );

    return existingQueueItem ? this.queue.update(snapshot) : this.queue.create(snapshot);
  }

  private resolveNextStatus(
    currentStatus: QueueStatus,
    filtered: boolean,
    mode: QueueUpdateMode,
    hasExistingQueueItem: boolean
  ): QueueStatus {
    if (FINAL_QUEUE_STATUSES.includes(currentStatus) || currentStatus === 'pending') return currentStatus;
    if (filtered) return 'skipped';

    if (mode === 'discover') {
      if (hasExistingQueueItem) {
        if (currentStatus === 'queued' || currentStatus === 'new' || currentStatus === 'skipped') {
          return currentStatus;
        }
      }
      return 'queued';
    }

    if (mode === 'reprioritize') {
      if (currentStatus === 'new') return 'new';
      return 'queued';
    }

    return currentStatus;
  }

  async enqueueJob(userId: string, job: JobRecord, settings?: UserSettings, profile?: UserProfile | null) {
    const activeSettings = settings || (await this.settingsService.getSettings(userId));
    const activeProfile = profile !== undefined ? profile : await this.profiles.getByUserId(userId);
    const [existingQueueItem, existingQueueItems] = await Promise.all([
      this.queue.findByJobId(userId, job.id),
      this.queue.listByUserId(userId)
    ]);
    const duplicateOwner = this.findDuplicateOwner(
      existingQueueItems,
      this.getDuplicateKeysForJob(job),
      existingQueueItem?.id || null
    );
    const priority = calculateQueuePriority(job, activeSettings, activeProfile);

    let requestedStatus: QueueStatus | undefined;
    let notes: string | null | undefined;

    if (duplicateOwner) {
      requestedStatus = 'skipped';
      notes = `duplicate_of:${duplicateOwner.id}`;
    } else if (priority.filteredReason) {
      requestedStatus = 'skipped';
      notes = priority.filteredReason;
    } else if (!existingQueueItem) {
      requestedStatus = 'queued';
      notes = null;
    }

    const queueItem = await this.persistQueueSnapshot(
      userId,
      job,
      activeSettings,
      activeProfile,
      existingQueueItem,
      'discover',
      requestedStatus,
      notes
    );

    return {
      queueItem,
      enqueued: queueItem.status === 'new' || queueItem.status === 'queued' || queueItem.status === 'pending',
      duplicate: !!duplicateOwner || !!existingQueueItem,
      reason: queueItem.notes
    };
  }

  async listQueue(userId: string, options: QueueListOptions = {}) {
    const queueItems = await this.queue.listByUserId(userId);
    return sortQueueItems(queueItems)
      .filter((item) => (options.status ? item.status === options.status : true))
      .slice(0, Math.max(options.limit || 100, 0));
  }

  async getSummary(userId: string) {
    const items = await this.listQueue(userId, { limit: 1000 });
    const readyItems = items.filter((item) => item.status === 'queued' || item.status === 'new');
    const eligibleEasyApplyItems = readyItems.filter((item) => item.easyApply);
    const counts = items.reduce<Record<QueueStatus, number>>(
      (acc, item) => {
        acc[item.status] += 1;
        return acc;
      },
      {
        new: 0,
        queued: 0,
        pending: 0,
        applied: 0,
        failed: 0,
        interview: 0,
        skipped: 0
      }
    );

    return {
      counts,
      queueState: {
        ready: readyItems.length,
        easyApplyReady: eligibleEasyApplyItems.length,
        inFlight: counts.pending,
        completed: counts.applied + counts.failed + counts.skipped + counts.interview
      },
      outcomes: {
        applied: counts.applied,
        failed: counts.failed,
        interview: counts.interview,
        skipped: counts.skipped
      },
      nextItem: readyItems[0] || null,
      nextEligibleItem: eligibleEasyApplyItems[0] || null,
      total: items.length
    };
  }

  async updateQueueItemStatus(userId: string, queueItemId: string, status: QueueStatus, notes?: string | null) {
    const existing = await this.queue.getById(userId, queueItemId);
    if (!existing) throw new HttpError(404, 'Queue item not found');
    const updated = await this.queue.update({
      ...existing,
      status,
      notes: notes === undefined ? existing.notes : notes,
      updatedAt: nowIso()
    });
    return updated;
  }

  async reprioritizeForUser(userId: string, options: QueuePrioritizeOptions = {}, settings?: UserSettings) {
    const activeSettings = settings || (await this.settingsService.getSettings(userId));
    const [queueItems, jobs] = await Promise.all([
      this.queue.listByUserId(userId),
      this.jobs.listByUserId(userId, 1000)
    ]);
    const profile = await this.profiles.getByUserId(userId);
    const jobsById = new Map(jobs.map((job) => [job.id, job]));
    const includeStatuses = options.includeStatuses?.length ? options.includeStatuses : ['new', 'queued', 'skipped'];

    for (const item of queueItems) {
      if (!includeStatuses.includes(item.status)) continue;
      const job = jobsById.get(item.jobId);
      if (!job) continue;
      await this.persistQueueSnapshot(
        userId,
        job,
        activeSettings,
        profile,
        item,
        'reprioritize',
        undefined,
        item.notes
      );
    }

    return {
      items: await this.listQueue(userId, { limit: 1000 }),
      summary: await this.getSummary(userId)
    };
  }

  async refreshQueueForUser(userId: string, settings?: UserSettings) {
    const activeSettings = settings || (await this.settingsService.getSettings(userId));
    const [jobs, existingQueueItems] = await Promise.all([
      this.jobs.listByUserId(userId, 1000),
      this.queue.listByUserId(userId)
    ]);
    const profile = await this.profiles.getByUserId(userId);

    const queueByJobId = new Map(existingQueueItems.map((item) => [item.jobId, item]));
    const stats: QueueRefreshStats = {
      scannedJobs: jobs.length,
      seededQueueItems: 0,
      eligibleNewCount: 0,
      promotedCount: 0,
      duplicateBlockedCount: 0,
      skippedCount: 0,
      preservedCount: 0
    };

    for (const job of jobs) {
      if (queueByJobId.has(job.id)) continue;
      const seededResult = await this.enqueueJob(userId, job, activeSettings, profile);
      queueByJobId.set(job.id, seededResult.queueItem);
      stats.seededQueueItems += 1;
      if (seededResult.queueItem.status === 'queued') {
        stats.promotedCount += 1;
      } else if (seededResult.queueItem.status === 'skipped') {
        stats.skippedCount += 1;
        if ((seededResult.reason || '').startsWith('duplicate_of:')) {
          stats.duplicateBlockedCount += 1;
        }
      }
    }

    const jobsById = new Map(jobs.map((job) => [job.id, job]));
    let latestQueueItems = await this.queue.listByUserId(userId);
    const candidates = sortQueueItems(latestQueueItems).filter((item) => item.status === 'new');
    stats.eligibleNewCount = candidates.length;

    for (const item of candidates) {
      const job = jobsById.get(item.jobId);
      if (!job) continue;

      const duplicateOwner = this.findDuplicateOwner(
        latestQueueItems,
        this.getDuplicateKeysForJob(job),
        item.id
      );
      const priority = calculateQueuePriority(job, activeSettings, profile);
      const requestedStatus: QueueStatus =
        duplicateOwner || priority.filteredReason ? 'skipped' : 'queued';
      const nextNotes = duplicateOwner
        ? `duplicate_of:${duplicateOwner.id}`
        : priority.filteredReason
          ? priority.filteredReason
          : null;
      const refreshedItem = await this.persistQueueSnapshot(
        userId,
        job,
        activeSettings,
        profile,
        item,
        'reprioritize',
        requestedStatus,
        nextNotes
      );

      if (refreshedItem.status === 'queued') {
        stats.promotedCount += 1;
      } else if (refreshedItem.status === 'skipped') {
        stats.skippedCount += 1;
        if ((nextNotes || '').startsWith('duplicate_of:')) {
          stats.duplicateBlockedCount += 1;
        }
      }

      latestQueueItems = latestQueueItems.map((entry) => (entry.id === refreshedItem.id ? refreshedItem : entry));
    }

    stats.preservedCount = Math.max(0, latestQueueItems.length - candidates.length);

    return {
      items: await this.listQueue(userId, { limit: 1000 }),
      summary: await this.getSummary(userId),
      refresh: stats
    };
  }

  async syncApplication(userId: string, input: SyncApplicationInput) {
    const dedupeKeys = buildLinkedInDuplicateAliases({
      sourceJobId: input.sourceJobId,
      sourceUrl: input.sourceUrl,
      title: input.title,
      company: input.company,
      location: input.location
    });
    let queueItem = input.queueItemId ? await this.queue.getById(userId, input.queueItemId) : null;
    let job = input.jobId ? await this.jobs.getById(userId, input.jobId) : null;
    if (!job && queueItem?.jobId) {
      job = await this.jobs.getById(userId, queueItem.jobId);
    }
    if (!job) {
      job = await this.jobs.findExisting({
        userId,
        platform: 'linkedin',
        sourceJobId: input.sourceJobId,
        sourceUrl: input.sourceUrl,
        dedupeKeys
      });
    }

    if (!job) {
      job = await this.jobs.create(
        createLinkedInJobRecord(userId, {
          sourceJobId: input.sourceJobId,
          sourceUrl: input.sourceUrl,
          title: input.title,
          company: input.company,
          location: input.location,
          workplaceType: input.workplaceType,
          employmentType: input.employmentType,
          isEasyApply: input.isEasyApply,
          descriptionSnippet: input.descriptionSnippet
        })
      );
    } else {
      job = await this.jobs.update(
        mergeLinkedInJobRecord(job, {
          sourceJobId: input.sourceJobId,
          sourceUrl: input.sourceUrl,
          title: input.title,
          company: input.company,
          location: input.location,
          workplaceType: input.workplaceType,
          employmentType: input.employmentType,
          isEasyApply: input.isEasyApply,
          descriptionSnippet: input.descriptionSnippet
        })
      );
    }

    const settings = await this.settingsService.getSettings(userId);
    const profile = await this.profiles.getByUserId(userId);
    if (!queueItem) {
      queueItem = await this.queue.findByJobId(userId, job.id);
    }
    if (!queueItem) {
      queueItem = await this.persistQueueSnapshot(
        userId,
        job,
        settings,
        profile,
        null,
        'status_sync',
        'queued',
        null
      );
    }

    const stamp = nowIso();
    const retryLimit = queueItem.retryLimit || DEFAULT_RETRY_LIMIT;
    let status: QueueStatus = input.status;
    let notes = input.notes === undefined ? queueItem.notes : input.notes;
    let retryCount = queueItem.retryCount || 0;
    let attemptCount = queueItem.attemptCount || 0;
    let lastAttemptAt = queueItem.lastAttemptAt || null;
    let lastFailureAt = queueItem.lastFailureAt || null;
    let lastError = queueItem.lastError || null;

    if (input.status === 'pending') {
      status = 'pending';
      if (queueItem.status !== 'pending') {
        attemptCount += 1;
        lastAttemptAt = stamp;
      } else {
        lastAttemptAt = queueItem.lastAttemptAt || stamp;
      }
      lastError = null;
    } else if (input.status === 'applied') {
      status = 'applied';
      attemptCount = Math.max(attemptCount, 1);
      lastAttemptAt = stamp;
      lastError = null;
      notes = input.notes ?? null;
    } else if (input.status === 'interview') {
      status = 'interview';
      lastError = null;
      notes = input.notes ?? queueItem.notes;
    } else if (input.status === 'skipped') {
      status = 'skipped';
      attemptCount = Math.max(attemptCount, 1);
      lastAttemptAt = stamp;
      notes = input.notes ?? queueItem.notes;
    } else if (input.status === 'failed') {
      retryCount += 1;
      attemptCount = Math.max(attemptCount, 1);
      lastAttemptAt = stamp;
      lastFailureAt = stamp;
      lastError = input.notes || queueItem.lastError || 'apply_failed';
      if (retryCount < retryLimit) {
        status = 'queued';
        notes = `retry_${retryCount}_of_${retryLimit}:${lastError}`;
      } else {
        status = 'failed';
        notes = input.notes ?? lastError;
      }
    }

    const baseSnapshot = await this.persistQueueSnapshot(
      userId,
      job,
      settings,
      profile,
      queueItem,
      'status_sync',
      status,
      notes
    );

    const updatedQueueItem = await this.queue.update({
      ...baseSnapshot,
      status,
      notes,
      retryCount,
      retryLimit,
      attemptCount,
      lastAttemptAt,
      lastFailureAt,
      lastError,
      updatedAt: nowIso()
    });

    return {
      queueItem: updatedQueueItem,
      summary: await this.getSummary(userId)
    };
  }
}
