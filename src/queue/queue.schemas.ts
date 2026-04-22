import { z } from 'zod';

export const queueStatusSchema = z.enum(['new', 'queued', 'pending', 'applied', 'failed', 'interview', 'skipped']);

export const queueQuerySchema = z.object({
  status: queueStatusSchema.optional(),
  limit: z.coerce.number().int().min(1).max(250).optional()
});

export const queueStatusUpdateSchema = z.object({
  status: queueStatusSchema,
  notes: z.string().trim().max(300).nullable().optional()
});

export const queuePrioritizeSchema = z.object({
  includeStatuses: z.array(queueStatusSchema).max(5).optional()
});

export const syncApplicationSchema = z.object({
  queueItemId: z.string().trim().optional(),
  sessionId: z.string().trim().optional(),
  jobId: z.string().trim().optional(),
  sourceJobId: z.string().trim().optional(),
  sourceUrl: z.string().trim().optional(),
  title: z.string().trim().min(1),
  company: z.string().trim().min(1),
  location: z.string().trim().optional(),
  workplaceType: z.string().trim().optional(),
  employmentType: z.string().trim().optional(),
  isEasyApply: z.boolean().optional(),
  descriptionSnippet: z.string().trim().max(4000).optional(),
  notes: z.string().trim().max(300).nullable().optional(),
  status: z.enum(['pending', 'applied', 'skipped', 'failed', 'interview'])
});
