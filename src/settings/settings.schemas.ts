import { z } from 'zod';

const stringListField = z.array(z.string().trim().min(1).max(120)).max(50);
const platformEnum = z.enum(['linkedin', 'indeed', 'greenhouse', 'lever']);

export const settingsUpdateSchema = z.object({
  targetJobKeywords: stringListField.optional(),
  preferredLocations: stringListField.optional(),
  workplacePreferences: z
    .object({
      remote: z.boolean().optional(),
      hybrid: z.boolean().optional(),
      onsite: z.boolean().optional()
    })
    .optional(),
  platformsEnabled: z.array(platformEnum).max(10).optional(),
  autoApply: z
    .object({
      enabled: z.boolean().optional(),
      requireManualReview: z.boolean().optional(),
      mode: z.enum(['placeholder', 'manual_review']).optional(),
      dailyApplicationLimitMin: z.number().int().min(1).max(500).nullable().optional(),
      dailyApplicationLimitMax: z.number().int().min(1).max(500).nullable().optional(),
      dailyApplicationLimitOverrideMin: z.number().int().min(1).max(500).nullable().optional(),
      dailyApplicationLimitOverrideMax: z.number().int().min(1).max(500).nullable().optional(),
      interJobDelayMinSec: z.number().int().min(0).max(600).nullable().optional(),
      interJobDelayMaxSec: z.number().int().min(0).max(600).nullable().optional(),
      stepDelayMinMs: z.number().int().min(0).max(10000).nullable().optional(),
      stepDelayMaxMs: z.number().int().min(0).max(10000).nullable().optional(),
      longPauseFrequencyMinJobs: z.number().int().min(1).max(50).nullable().optional(),
      longPauseFrequencyMaxJobs: z.number().int().min(1).max(50).nullable().optional(),
      longPauseMinSec: z.number().int().min(0).max(1800).nullable().optional(),
      longPauseMaxSec: z.number().int().min(0).max(1800).nullable().optional()
    })
    .optional(),
  discovery: z
    .object({
      keywords: stringListField.optional(),
      locations: stringListField.optional(),
      employmentTypes: stringListField.optional(),
      experienceLevels: stringListField.optional(),
      skipKeywords: stringListField.optional(),
      remoteOnly: z.boolean().optional(),
      easyApplyOnly: z.boolean().optional()
    })
    .optional(),
  queue: z
    .object({
      prioritizeEasyApply: z.boolean().optional(),
      targetKeywords: stringListField.optional(),
      targetLocations: stringListField.optional(),
      blockedCompanies: stringListField.optional(),
      dailyLimit: z.number().int().min(1).max(500).nullable().optional()
    })
    .optional(),
  scheduler: z
    .object({
      enabled: z.boolean().optional(),
      timezone: z.string().trim().max(80).nullable().optional(),
      startHour: z.number().int().min(0).max(23).nullable().optional(),
      endHour: z.number().int().min(0).max(23).nullable().optional()
    })
    .optional(),
  applyLimits: z
    .object({
      daily: z.number().int().min(1).max(500).nullable().optional(),
      weekly: z.number().int().min(1).max(2000).nullable().optional()
    })
    .optional(),
  scoringRules: z
    .object({
      keywordWeight: z.number().int().min(0).max(100).optional(),
      locationWeight: z.number().int().min(0).max(100).optional(),
      experienceWeight: z.number().int().min(0).max(100).optional(),
      employmentTypeWeight: z.number().int().min(0).max(100).optional(),
      workplaceWeight: z.number().int().min(0).max(100).optional(),
      easyApplyWeight: z.number().int().min(0).max(100).optional(),
      recencyWeight: z.number().int().min(0).max(100).optional()
    })
    .optional(),
  subscriptionFlags: z
    .object({
      plan: z.string().trim().max(80).nullable().optional(),
      billingActive: z.boolean().optional(),
      automationUnlocked: z.boolean().optional(),
      analyticsUnlocked: z.boolean().optional()
    })
    .optional(),
  extension: z
    .object({
      extensionVersion: z.string().trim().max(40).nullable().optional(),
      autoSyncProfile: z.boolean().optional(),
      lastSyncedAt: z.string().datetime().nullable().optional()
    })
    .optional()
});
