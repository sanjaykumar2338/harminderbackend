import type { DiscoveryService } from './discovery.service';
import { asyncHandler } from '../lib/http';
import { linkedInImportSchema } from './discovery.schemas';

const parseLimit = (value: unknown, fallback = 20) => {
  const parsed = Number(value);
  if (!Number.isFinite(parsed) || parsed <= 0) return fallback;
  return Math.min(Math.round(parsed), 100);
};

export const createDiscoveryController = (discoveryService: DiscoveryService) => ({
  importLinkedInJobs: asyncHandler(async (req, res) => {
    const payload = linkedInImportSchema.parse(req.body);
    const result = await discoveryService.importLinkedInJobs(req.auth!.sub, payload);
    res.status(201).json(result);
  }),

  listRuns: asyncHandler(async (req, res) => {
    const items = await discoveryService.listDiscoveryRuns(req.auth!.sub, parseLimit(req.query.limit));
    res.json({ items });
  })
});
