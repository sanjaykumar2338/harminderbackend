import type { JobsService } from './jobs.service';
import { asyncHandler } from '../lib/http';
import type { DiscoveryService } from '../discovery/discovery.service';
import { linkedInImportSchema } from '../discovery/discovery.schemas';

const parseLimit = (value: unknown, fallback = 100) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(Math.round(parsed), 250);
};

export const createJobsController = (jobsService: JobsService, discoveryService: DiscoveryService) => ({
  discoverJobs: asyncHandler(async (req, res) => {
    const payload = linkedInImportSchema.parse(req.body);
    const result = await discoveryService.importLinkedInJobs(req.auth!.sub, payload);
    res.status(201).json(result);
  }),

  listJobs: asyncHandler(async (req, res) => {
    const jobs = await jobsService.listJobs(req.auth!.sub, parseLimit(req.query.limit));
    res.json({ items: jobs });
  }),

  getJob: asyncHandler(async (req, res) => {
    const job = await jobsService.getJob(req.auth!.sub, String(req.params.jobId || ''));
    res.json(job);
  })
});
