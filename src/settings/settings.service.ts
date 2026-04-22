import type { SettingsRepository, UserRepository } from '../lib/repositories';
import { HttpError } from '../lib/errors';
import { nowIso } from '../lib/time';
import type { UserSettings } from '../types/domain';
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
    dailyApplicationLimitMin?: number | null;
    dailyApplicationLimitMax?: number | null;
    dailyApplicationLimitOverrideMin?: number | null;
    dailyApplicationLimitOverrideMax?: number | null;
    interJobDelayMinSec?: number | null;
    interJobDelayMaxSec?: number | null;
    stepDelayMinMs?: number | null;
    stepDelayMaxMs?: number | null;
    longPauseFrequencyMinJobs?: number | null;
    longPauseFrequencyMaxJobs?: number | null;
    longPauseMinSec?: number | null;
    longPauseMaxSec?: number | null;
  };
  discovery?: {
    keywords?: string[];
    locations?: string[];
    employmentTypes?: string[];
    experienceLevels?: string[];
    skipKeywords?: string[];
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
    experienceWeight?: number;
    employmentTypeWeight?: number;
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

type DailyLimitSource = 'none' | 'session_override' | 'user_override' | 'plan' | 'legacy';

interface ResolvedDailyApplicationLimit {
  settings: UserSettings;
  source: DailyLimitSource;
  target: number | null;
  rangeMin: number | null;
  rangeMax: number | null;
}

const todayDateKey = () => nowIso().slice(0, 10);

const toPositiveIntOrNull = (value: unknown) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric <= 0) return null;
  return Math.floor(numeric);
};

const normalizeDailyLimitRange = (minValue: unknown, maxValue: unknown) => {
  const min = toPositiveIntOrNull(minValue);
  const max = toPositiveIntOrNull(maxValue);
  if (min === null && max === null) {
    return { min: null, max: null };
  }
  if (min === null) {
    return { min: max, max };
  }
  if (max === null) {
    return { min, max: min };
  }
  return {
    min: Math.min(min, max),
    max: Math.max(min, max)
  };
};

const pickRandomInt = (min: number, max: number) =>
  min >= max ? min : min + Math.floor(Math.random() * (max - min + 1));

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

  private async persistSettings(settings: UserSettings) {
    return this.settings.upsert(
      sanitizeSettings({
        ...settings,
        updatedAt: nowIso()
      })
    );
  }

  private async resolveStoredDailyApplicationTarget(
    settings: UserSettings,
    range: { min: number; max: number },
    source: Exclude<DailyLimitSource, 'none' | 'session_override' | 'legacy'>
  ): Promise<ResolvedDailyApplicationLimit> {
    const today = todayDateKey();
    const storedTarget = toPositiveIntOrNull(settings.autoApply.currentDayApplicationTarget);
    const storedDate = (settings.autoApply.currentDayApplicationTargetDate || '').slice(0, 10);
    if (
      storedTarget !== null &&
      storedDate === today &&
      storedTarget >= range.min &&
      storedTarget <= range.max
    ) {
      return {
        settings,
        source,
        target: storedTarget,
        rangeMin: range.min,
        rangeMax: range.max
      };
    }

    const target = pickRandomInt(range.min, range.max);
    const nextSettings = await this.persistSettings({
      ...settings,
      autoApply: {
        ...settings.autoApply,
        currentDayApplicationTarget: target,
        currentDayApplicationTargetDate: today
      }
    });

    return {
      settings: nextSettings,
      source,
      target,
      rangeMin: range.min,
      rangeMax: range.max
    };
  }

  async getSettings(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new HttpError(404, 'User not found');
    return this.withDefaults(userId, await this.settings.getByUserId(userId));
  }

  async resolveDailyApplicationLimit(userId: string, requestedMaxApplications?: number | null) {
    const settings = await this.getSettings(userId);
    const requestedTarget = toPositiveIntOrNull(requestedMaxApplications);
    if (requestedTarget !== null) {
      return {
        settings,
        source: 'session_override' as const,
        target: requestedTarget,
        rangeMin: requestedTarget,
        rangeMax: requestedTarget
      };
    }

    const overrideRange = normalizeDailyLimitRange(
      settings.autoApply.dailyApplicationLimitOverrideMin,
      settings.autoApply.dailyApplicationLimitOverrideMax
    );
    if (overrideRange.min !== null && overrideRange.max !== null) {
      return this.resolveStoredDailyApplicationTarget(
        settings,
        { min: overrideRange.min, max: overrideRange.max },
        'user_override'
      );
    }

    const planRange = normalizeDailyLimitRange(
      settings.autoApply.dailyApplicationLimitMin,
      settings.autoApply.dailyApplicationLimitMax
    );
    if (planRange.min !== null && planRange.max !== null) {
      return this.resolveStoredDailyApplicationTarget(
        settings,
        { min: planRange.min, max: planRange.max },
        'plan'
      );
    }

    const legacyTarget =
      toPositiveIntOrNull(settings.applyLimits.daily) ?? toPositiveIntOrNull(settings.queue.dailyLimit);
    if (legacyTarget !== null) {
      return {
        settings,
        source: 'legacy',
        target: legacyTarget,
        rangeMin: legacyTarget,
        rangeMax: legacyTarget
      };
    }

    if (settings.autoApply.currentDayApplicationTarget || settings.autoApply.currentDayApplicationTargetDate) {
      const clearedSettings = await this.persistSettings({
        ...settings,
        autoApply: {
          ...settings.autoApply,
          currentDayApplicationTarget: null,
          currentDayApplicationTargetDate: null
        }
      });
      return {
        settings: clearedSettings,
        source: 'none',
        target: null,
        rangeMin: null,
        rangeMax: null
      };
    }

    return {
      settings,
      source: 'none',
      target: null,
      rangeMin: null,
      rangeMax: null
    };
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
