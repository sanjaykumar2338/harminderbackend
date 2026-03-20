import { z } from 'zod';

const metadataSchema = z.record(z.unknown());

const linkedInJobCandidateSchema = z.object({
  sourceJobId: z.string().trim().optional(),
  sourceUrl: z.string().trim().optional(),
  jobUrl: z.string().trim().optional(),
  sourcePlatform: z.string().trim().optional(),
  title: z.string().trim().min(1),
  company: z.string().trim().min(1),
  location: z.string().trim().optional(),
  workplaceType: z.string().trim().optional(),
  employmentType: z.string().trim().optional(),
  isEasyApply: z.boolean().optional(),
  discoveredAt: z.string().datetime().optional(),
  postedTimeText: z.string().trim().max(120).optional(),
  descriptionSnippet: z.string().trim().max(4000).optional(),
  metadata: metadataSchema.optional()
});

export const linkedInImportSchema = z.object({
  sourceUrl: z.string().trim().optional(),
  enqueue: z.boolean().optional().default(true),
  jobs: z.array(linkedInJobCandidateSchema).min(1).max(250)
});
