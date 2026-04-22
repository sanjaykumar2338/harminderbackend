import type { LinkedInJobCandidate } from '../types/domain';
import { createId } from '../lib/ids';
import type { DiscoveryRunRepository, JobRepository } from '../lib/repositories';
import { nowIso } from '../lib/time';
import { buildLinkedInDuplicateAliases, createLinkedInJobRecord, mergeLinkedInJobRecord } from '../jobs/job-normalization';
import type { QueueService } from '../queue/queue.service';
import type { SettingsService } from '../settings/settings.service';
import { LinkedInDiscoveryAdapter } from './linkedin-discovery.adapter';

interface LinkedInImportInput {
  sourceUrl?: string;
  enqueue?: boolean;
  jobs: LinkedInJobCandidate[];
}

export class DiscoveryService {
  private readonly linkedInAdapter = new LinkedInDiscoveryAdapter();

  constructor(
    private readonly jobs: JobRepository,
    private readonly discoveryRuns: DiscoveryRunRepository,
    private readonly settingsService: SettingsService,
    private readonly queueService: QueueService
  ) {}

  async importLinkedInJobs(userId: string, input: LinkedInImportInput) {
    const settings = await this.settingsService.getSettings(userId);
    const enqueue = input.enqueue !== false;
    let newJobCount = 0;
    let duplicateCount = 0;
    let queuedCount = 0;
    let filteredCount = 0;

    for (const rawCandidate of input.jobs) {
      const candidate = this.linkedInAdapter.normalize(rawCandidate);
      const normalizedJob = createLinkedInJobRecord(userId, candidate);
      const existing = await this.jobs.findExisting({
        userId,
        platform: normalizedJob.platform,
        sourceJobId: normalizedJob.sourceJobId,
        sourceUrl: normalizedJob.sourceUrl,
        dedupeKey: normalizedJob.dedupeKey,
        dedupeKeys: buildLinkedInDuplicateAliases({
          sourceJobId: normalizedJob.sourceJobId,
          sourceUrl: normalizedJob.sourceUrl,
          title: normalizedJob.title,
          company: normalizedJob.company,
          location: normalizedJob.location
        })
      });

      if (existing) {
        duplicateCount += 1;
        const merged = mergeLinkedInJobRecord(existing, candidate);
        const updatedJob = await this.jobs.update(merged);
        if (enqueue) {
          await this.queueService.enqueueJob(userId, updatedJob, settings);
        }
        continue;
      }

      const createdJob = await this.jobs.create(normalizedJob);
      newJobCount += 1;
      if (enqueue) {
        const queueResult = await this.queueService.enqueueJob(userId, createdJob, settings);
        if (queueResult.queueItem.status === 'queued') queuedCount += 1;
        else if (queueResult.queueItem.status === 'skipped') filteredCount += 1;
      }
    }

    const run = await this.discoveryRuns.create({
      id: createId('discover'),
      userId,
      platform: 'linkedin',
      sourceUrl: input.sourceUrl?.trim() || null,
      importedCount: input.jobs.length,
      newJobCount,
      duplicateCount,
      queuedCount,
      filteredCount,
      createdAt: nowIso()
    });

    return {
      run,
      queueSummary: await this.queueService.getSummary(userId)
    };
  }

  async listDiscoveryRuns(userId: string, limit = 20) {
    return this.discoveryRuns.listByUserId(userId, limit);
  }
}
