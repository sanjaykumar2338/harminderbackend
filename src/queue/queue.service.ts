import type { JobRecord, QueueItem, QueueStatus, UserSettings } from '../types/domain';
import { HttpError } from '../lib/errors';
import { createId } from '../lib/ids';
import { nowIso } from '../lib/time';
import type { JobRepository, QueueRepository } from '../lib/repositories';
import type { SettingsService } from '../settings/settings.service';
import { calculateQueuePriority } from './queue-priority.service';
import { createLinkedInJobRecord, mergeLinkedInJobRecord } from '../jobs/job-normalization';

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
  status: Extract<QueueStatus, 'applied' | 'skipped' | 'failed'>;
}

const TERMINAL_QUEUE_STATUSES: QueueStatus[] = ['applied', 'failed'];
const LOCKED_QUEUE_STATUSES: QueueStatus[] = ['queued', 'skipped', 'applied', 'failed'];

const buildStatusRank = (status: QueueStatus) => {
  const rank: Record<QueueStatus, number> = {
    new: 0,
    queued: 1,
    skipped: 2,
    applied: 3,
    failed: 4
  };
  return rank[status];
};

const sortQueueItems = (items: QueueItem[]) =>
  [...items].sort((left, right) => {
    const statusDiff = buildStatusRank(left.status) - buildStatusRank(right.status);
    if (statusDiff !== 0) return statusDiff;
    if (right.priorityScore !== left.priorityScore) return right.priorityScore - left.priorityScore;
    if (right.discoveredAt !== left.discoveredAt) return right.discoveredAt.localeCompare(left.discoveredAt);
    if (right.updatedAt !== left.updatedAt) return right.updatedAt.localeCompare(left.updatedAt);
    return left.id.localeCompare(right.id);
  });

export class QueueService {
  constructor(
    private readonly jobs: JobRepository,
    private readonly queue: QueueRepository,
    private readonly settingsService: SettingsService
  ) {}

  private buildQueueItemSnapshot(
    userId: string,
    job: JobRecord,
    status: QueueStatus,
    priorityScore: number,
    matchedSignals: string[],
    notes: string | null,
    existing?: QueueItem | null
  ): QueueItem {
    const stamp = nowIso();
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
      priorityTier: priorityScore >= 80 ? 'high' : priorityScore >= 55 ? 'medium' : 'low',
      duplicateKey: job.dedupeKey,
      matchedSignals,
      notes,
      createdAt: existing?.createdAt || stamp,
      updatedAt: stamp
    };
  }

  private async persistQueueSnapshot(
    userId: string,
    job: JobRecord,
    settings: UserSettings,
    existingQueueItem: QueueItem | null,
    mode: QueueUpdateMode,
    requestedStatus?: QueueStatus,
    notes?: string | null
  ) {
    const priority = calculateQueuePriority(job, settings);
    const currentStatus = existingQueueItem?.status || 'new';
    const nextStatus = requestedStatus
      ? requestedStatus
      : this.resolveNextStatus(currentStatus, !!priority.filteredReason, mode);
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
      priority.filteredReason ? 0 : priority.score,
      priority.filteredReason ? [] : priority.matchedSignals,
      nextNotes,
      existingQueueItem
    );

    return existingQueueItem ? this.queue.update(snapshot) : this.queue.create(snapshot);
  }

  private resolveNextStatus(currentStatus: QueueStatus, filtered: boolean, mode: QueueUpdateMode): QueueStatus {
    if (TERMINAL_QUEUE_STATUSES.includes(currentStatus)) return currentStatus;
    if (filtered) return 'skipped';

    if (mode === 'discover') {
      if (currentStatus === 'queued') return 'queued';
      if (currentStatus === 'skipped') return 'skipped';
      return currentStatus === 'new' ? 'new' : 'new';
    }

    if (mode === 'reprioritize') {
      if (currentStatus === 'queued') return 'queued';
      return 'new';
    }

    return currentStatus;
  }

  async enqueueJob(userId: string, job: JobRecord, settings?: UserSettings) {
    const activeSettings = settings || (await this.settingsService.getSettings(userId));
    const existingQueueItem = await this.queue.findByJobId(userId, job.id);
    const queueItem = await this.persistQueueSnapshot(
      userId,
      job,
      activeSettings,
      existingQueueItem,
      'discover',
      undefined,
      undefined
    );
    return {
      queueItem,
      enqueued: queueItem.status === 'new' || queueItem.status === 'queued',
      duplicate: !!existingQueueItem,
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
    const counts = items.reduce<Record<QueueStatus, number>>(
      (acc, item) => {
        acc[item.status] += 1;
        return acc;
      },
      {
        new: 0,
        queued: 0,
        applied: 0,
        skipped: 0,
        failed: 0
      }
    );

    return {
      counts,
      nextItem: items.find((item) => item.status === 'queued') || items.find((item) => item.status === 'new') || null,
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

    const queueByJobId = new Map(existingQueueItems.map((item) => [item.jobId, item]));
    const queueItems = [...existingQueueItems];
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
      const seededItem = await this.persistQueueSnapshot(userId, job, activeSettings, null, 'discover', undefined, undefined);
      queueByJobId.set(job.id, seededItem);
      queueItems.push(seededItem);
      stats.seededQueueItems += 1;
    }

    const jobsById = new Map(jobs.map((job) => [job.id, job]));
    const lockedByDuplicateKey = new Map<string, QueueItem>();
    sortQueueItems(queueItems).forEach((item) => {
      if (!LOCKED_QUEUE_STATUSES.includes(item.status)) return;
      if (!item.duplicateKey || lockedByDuplicateKey.has(item.duplicateKey)) return;
      lockedByDuplicateKey.set(item.duplicateKey, item);
    });

    const candidates = sortQueueItems(queueItems).filter((item) => item.status === 'new');
    stats.eligibleNewCount = candidates.length;

    for (const item of candidates) {
      const job = jobsById.get(item.jobId);
      if (!job) continue;

      const lockedDuplicate = item.duplicateKey ? lockedByDuplicateKey.get(item.duplicateKey) : null;
      if (lockedDuplicate && lockedDuplicate.id !== item.id) {
        const skippedItem = await this.persistQueueSnapshot(
          userId,
          job,
          activeSettings,
          item,
          'reprioritize',
          'skipped',
          `duplicate_of:${lockedDuplicate.id}`
        );
        lockedByDuplicateKey.set(skippedItem.duplicateKey, lockedDuplicate);
        stats.duplicateBlockedCount += 1;
        stats.skippedCount += 1;
        continue;
      }

      const priority = calculateQueuePriority(job, activeSettings);
      const requestedStatus: QueueStatus = priority.filteredReason ? 'skipped' : 'queued';
      const nextNotes = priority.filteredReason ? priority.filteredReason : null;
      const refreshedItem = await this.persistQueueSnapshot(
        userId,
        job,
        activeSettings,
        item,
        'reprioritize',
        requestedStatus,
        nextNotes
      );

      if (refreshedItem.status === 'queued') {
        stats.promotedCount += 1;
      } else if (refreshedItem.status === 'skipped') {
        stats.skippedCount += 1;
      }

      if (refreshedItem.duplicateKey) {
        lockedByDuplicateKey.set(refreshedItem.duplicateKey, refreshedItem);
      }
    }

    stats.preservedCount = queueItems.length - candidates.length;

    return {
      items: await this.listQueue(userId, { limit: 1000 }),
      summary: await this.getSummary(userId),
      refresh: stats
    };
  }

  async syncApplication(userId: string, input: SyncApplicationInput) {
    let job = input.jobId ? await this.jobs.getById(userId, input.jobId) : null;
    if (!job) {
      job = await this.jobs.findExisting({
        userId,
        platform: 'linkedin',
        sourceJobId: input.sourceJobId,
        sourceUrl: input.sourceUrl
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
    const existingQueueItem = await this.queue.findByJobId(userId, job.id);
    const queueItem = await this.persistQueueSnapshot(
      userId,
      job,
      settings,
      existingQueueItem,
      'status_sync',
      input.status,
      input.notes
    );

    return queueItem;
  }
}
