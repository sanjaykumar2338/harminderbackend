import { HttpError } from '../lib/errors';
import type { JobRepository, QueueRepository } from '../lib/repositories';

export class JobsService {
  constructor(
    private readonly jobs: JobRepository,
    private readonly queue: QueueRepository
  ) {}

  async listJobs(userId: string, limit = 100) {
    const [jobs, queueItems] = await Promise.all([
      this.jobs.listByUserId(userId, limit),
      this.queue.listByUserId(userId)
    ]);

    const queueByJobId = new Map(queueItems.map((item) => [item.jobId, item]));
    return jobs.map((job) => ({
      ...job,
      queueItem: queueByJobId.get(job.id) || null
    }));
  }

  async getJob(userId: string, jobId: string) {
    const [job, queueItem] = await Promise.all([
      this.jobs.getById(userId, jobId),
      this.queue.listByUserId(userId)
    ]);
    if (!job) throw new HttpError(404, 'Job not found');
    return {
      ...job,
      queueItem: queueItem.find((item) => item.jobId === job.id) || null
    };
  }
}
