import type { SettingsRepository, UserRepository } from '../lib/repositories';
import { HttpError } from '../lib/errors';
import { nowIso } from '../lib/time';
import { createDefaultSettings, sanitizeSettings } from './settings.utils';

interface UpdateSettingsInput {
  targetJobKeywords?: string[];
  preferredLocations?: string[];
  workplacePreferences?: {
    remote?: boolean;
    hybrid?: boolean;
    onsite?: boolean;
  };
  platformsEnabled?: Array<'linkedin' | 'indeed' | 'greenhouse' | 'lever'>;
  autoApply?: {
    enabled?: boolean;
    requireManualReview?: boolean;
    mode?: 'placeholder' | 'manual_review';
  };
  discovery?: {
    keywords?: string[];
    locations?: string[];
    remoteOnly?: boolean;
    easyApplyOnly?: boolean;
  };
  queue?: {
    prioritizeEasyApply?: boolean;
    targetKeywords?: string[];
    targetLocations?: string[];
    blockedCompanies?: string[];
    dailyLimit?: number | null;
  };
  scheduler?: {
    enabled?: boolean;
    timezone?: string | null;
    startHour?: number | null;
    endHour?: number | null;
  };
  applyLimits?: {
    daily?: number | null;
    weekly?: number | null;
  };
  scoringRules?: {
    keywordWeight?: number;
    locationWeight?: number;
    workplaceWeight?: number;
    easyApplyWeight?: number;
    recencyWeight?: number;
  };
  subscriptionFlags?: {
    plan?: string | null;
    billingActive?: boolean;
    automationUnlocked?: boolean;
    analyticsUnlocked?: boolean;
  };
  extension?: {
    extensionVersion?: string | null;
    autoSyncProfile?: boolean;
    lastSyncedAt?: string | null;
  };
}

export class SettingsService {
  constructor(
    private readonly users: UserRepository,
    private readonly settings: SettingsRepository
  ) {}

  private withDefaults(userId: string, partialSettings: Partial<ReturnType<typeof createDefaultSettings>> | null) {
    const defaults = createDefaultSettings(userId);
    const raw = partialSettings || {};
    return sanitizeSettings({
      ...defaults,
      ...raw,
      workplacePreferences: {
        ...defaults.workplacePreferences,
        ...(raw.workplacePreferences || {})
      },
      autoApply: {
        ...defaults.autoApply,
        ...(raw.autoApply || {})
      },
      discovery: {
        ...defaults.discovery,
        ...(raw.discovery || {})
      },
      queue: {
        ...defaults.queue,
        ...(raw.queue || {})
      },
      scheduler: {
        ...defaults.scheduler,
        ...(raw.scheduler || {})
      },
      applyLimits: {
        ...defaults.applyLimits,
        ...(raw.applyLimits || {})
      },
      scoringRules: {
        ...defaults.scoringRules,
        ...(raw.scoringRules || {})
      },
      subscriptionFlags: {
        ...defaults.subscriptionFlags,
        ...(raw.subscriptionFlags || {})
      },
      extension: {
        ...defaults.extension,
        ...(raw.extension || {})
      }
    });
  }

  async getSettings(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new HttpError(404, 'User not found');
    return this.withDefaults(userId, await this.settings.getByUserId(userId));
  }

  async updateSettings(userId: string, input: UpdateSettingsInput) {
    const user = await this.users.findById(userId);
    if (!user) throw new HttpError(404, 'User not found');

    const existing = this.withDefaults(userId, await this.settings.getByUserId(userId));
    const nextKeywords = input.targetJobKeywords ?? input.discovery?.keywords;
    const nextLocations = input.preferredLocations ?? input.discovery?.locations;
    const merged = sanitizeSettings({
      ...existing,
      targetJobKeywords: nextKeywords ?? existing.targetJobKeywords,
      preferredLocations: nextLocations ?? existing.preferredLocations,
      workplacePreferences: {
        ...existing.workplacePreferences,
        ...input.workplacePreferences
      },
      platformsEnabled: input.platformsEnabled ?? existing.platformsEnabled,
      autoApply: {
        ...existing.autoApply,
        ...input.autoApply
      },
      discovery: {
        ...existing.discovery,
        ...input.discovery,
        keywords: nextKeywords ?? existing.discovery.keywords,
        locations: nextLocations ?? existing.discovery.locations
      },
      queue: {
        ...existing.queue,
        ...input.queue
      },
      scheduler: {
        ...existing.scheduler,
        ...input.scheduler
      },
      applyLimits: {
        ...existing.applyLimits,
        ...input.applyLimits
      },
      scoringRules: {
        ...existing.scoringRules,
        ...input.scoringRules
      },
      subscriptionFlags: {
        ...existing.subscriptionFlags,
        ...input.subscriptionFlags
      },
      extension: {
        ...existing.extension,
        ...input.extension
      },
      updatedAt: nowIso()
    });

    return this.settings.upsert(merged);
  }
}
