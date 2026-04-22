import { z } from 'zod';

export const automationTriggerSourceSchema = z.enum(['extension', 'backend']);

export const automationSessionStartSchema = z.object({
  triggerSource: automationTriggerSourceSchema.optional(),
  maxApplications: z.number().int().min(1).max(200).nullable().optional(),
  resume: z.boolean().optional()
});

export const automationSessionHeartbeatSchema = z.object({
  currentQueueItemId: z.string().trim().nullable().optional(),
  lastMessage: z.string().trim().max(300).nullable().optional()
});

export const automationSessionClaimNextSchema = z.object({
  sessionId: z.string().trim().min(1)
});

export const automationSessionCommandSchema = z.object({
  sessionId: z.string().trim().min(1).optional()
});

export const automationSessionReportQuerySchema = z.object({
  limit: z.coerce.number().int().min(1).max(50).optional()
});
