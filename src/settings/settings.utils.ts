import type { SupportedPlatform, UserSettings } from '../types/domain';
import { normalizeDistinctList } from '../lib/normalize';
import { nowIso } from '../lib/time';

const ALLOWED_PLATFORMS: SupportedPlatform[] = ['linkedin', 'indeed', 'greenhouse', 'lever'];
const clampIntOrNull = (value: number | null | undefined, min: number, max: number) => {
  const numeric = Number(value);
  if (!Number.isFinite(numeric) || numeric < min) return null;
  return Math.min(max, Math.max(min, Math.floor(numeric)));
};

const normalizeNullableRange = (
  minValue: number | null | undefined,
  maxValue: number | null | undefined,
  {
    minBound,
    maxBound
  }: {
    minBound: number;
    maxBound: number;
  }
) => {
  const min = clampIntOrNull(minValue, minBound, maxBound);
  const max = clampIntOrNull(maxValue, minBound, maxBound);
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

const sanitizeDateOnly = (value: string | null | undefined) => {
  const raw = (value || '').toString().trim();
  if (!raw) return null;
  const date = raw.slice(0, 10);
  return /^\d{4}-\d{2}-\d{2}$/.test(date) ? date : null;
};

const sanitizePlatforms = (platforms: SupportedPlatform[] = []) => {
  const seen = new Set<string>();
  const output: SupportedPlatform[] = [];
  const fallback: SupportedPlatform[] = ['linkedin'];
  platforms.forEach((platform) => {
    if (!ALLOWED_PLATFORMS.includes(platform)) return;
    if (seen.has(platform)) return;
    seen.add(platform);
    output.push(platform);
  });
  return output.length ? output : fallback;
};

export const createDefaultSettings = (userId: string): UserSettings => {
  const stamp = nowIso();
  return {
    userId,
    targetJobKeywords: [],
    preferredLocations: [],
    workplacePreferences: {
      remote: true,
      hybrid: true,
      onsite: true
    },
    platformsEnabled: ['linkedin'],
    autoApply: {
      enabled: false,
      requireManualReview: true,
      mode: 'manual_review',
      dailyApplicationLimitMin: null,
      dailyApplicationLimitMax: null,
      dailyApplicationLimitOverrideMin: null,
      dailyApplicationLimitOverrideMax: null,
      currentDayApplicationTarget: null,
      currentDayApplicationTargetDate: null,
      interJobDelayMinSec: 8,
      interJobDelayMaxSec: 15,
      stepDelayMinMs: 700,
      stepDelayMaxMs: 1800,
      longPauseFrequencyMinJobs: 4,
      longPauseFrequencyMaxJobs: 7,
      longPauseMinSec: 45,
      longPauseMaxSec: 120
    },
    discovery: {
      keywords: [],
      locations: [],
      employmentTypes: [],
      experienceLevels: [],
      skipKeywords: [],
      remoteOnly: false,
      easyApplyOnly: false
    },
    queue: {
      prioritizeEasyApply: true,
      targetKeywords: [],
      targetLocations: [],
      blockedCompanies: [],
      dailyLimit: null
    },
    scheduler: {
      enabled: false,
      timezone: null,
      startHour: null,
      endHour: null
    },
    applyLimits: {
      daily: null,
      weekly: null
    },
    scoringRules: {
      keywordWeight: 10,
      locationWeight: 8,
      experienceWeight: 12,
      employmentTypeWeight: 7,
      workplaceWeight: 6,
      easyApplyWeight: 25,
      recencyWeight: 20
    },
    subscriptionFlags: {
      plan: null,
      billingActive: false,
      automationUnlocked: false,
      analyticsUnlocked: false
    },
    extension: {
      extensionVersion: null,
      autoSyncProfile: true,
      lastSyncedAt: null
    },
    createdAt: stamp,
    updatedAt: stamp
  };
};

export const sanitizeSettings = (settings: UserSettings): UserSettings => ({
  ...settings,
  targetJobKeywords: normalizeDistinctList(settings.targetJobKeywords),
  preferredLocations: normalizeDistinctList(settings.preferredLocations),
  workplacePreferences: {
    remote: settings.workplacePreferences.remote !== false,
    hybrid: settings.workplacePreferences.hybrid !== false,
    onsite: settings.workplacePreferences.onsite !== false
  },
  platformsEnabled: sanitizePlatforms(settings.platformsEnabled),
  autoApply: {
    ...settings.autoApply,
    enabled: settings.autoApply.enabled === true,
    requireManualReview: settings.autoApply.requireManualReview !== false,
    mode: settings.autoApply.mode === 'placeholder' ? 'placeholder' : 'manual_review',
    dailyApplicationLimitMin: normalizeNullableRange(
      settings.autoApply.dailyApplicationLimitMin,
      settings.autoApply.dailyApplicationLimitMax,
      { minBound: 1, maxBound: 500 }
    ).min,
    dailyApplicationLimitMax: normalizeNullableRange(
      settings.autoApply.dailyApplicationLimitMin,
      settings.autoApply.dailyApplicationLimitMax,
      { minBound: 1, maxBound: 500 }
    ).max,
    dailyApplicationLimitOverrideMin: normalizeNullableRange(
      settings.autoApply.dailyApplicationLimitOverrideMin,
      settings.autoApply.dailyApplicationLimitOverrideMax,
      { minBound: 1, maxBound: 500 }
    ).min,
    dailyApplicationLimitOverrideMax: normalizeNullableRange(
      settings.autoApply.dailyApplicationLimitOverrideMin,
      settings.autoApply.dailyApplicationLimitOverrideMax,
      { minBound: 1, maxBound: 500 }
    ).max,
    currentDayApplicationTarget: clampIntOrNull(settings.autoApply.currentDayApplicationTarget, 1, 500),
    currentDayApplicationTargetDate: sanitizeDateOnly(settings.autoApply.currentDayApplicationTargetDate),
    interJobDelayMinSec: normalizeNullableRange(
      settings.autoApply.interJobDelayMinSec,
      settings.autoApply.interJobDelayMaxSec,
      { minBound: 0, maxBound: 600 }
    ).min,
    interJobDelayMaxSec: normalizeNullableRange(
      settings.autoApply.interJobDelayMinSec,
      settings.autoApply.interJobDelayMaxSec,
      { minBound: 0, maxBound: 600 }
    ).max,
    stepDelayMinMs: normalizeNullableRange(
      settings.autoApply.stepDelayMinMs,
      settings.autoApply.stepDelayMaxMs,
      { minBound: 0, maxBound: 10000 }
    ).min,
    stepDelayMaxMs: normalizeNullableRange(
      settings.autoApply.stepDelayMinMs,
      settings.autoApply.stepDelayMaxMs,
      { minBound: 0, maxBound: 10000 }
    ).max,
    longPauseFrequencyMinJobs: normalizeNullableRange(
      settings.autoApply.longPauseFrequencyMinJobs,
      settings.autoApply.longPauseFrequencyMaxJobs,
      { minBound: 1, maxBound: 50 }
    ).min,
    longPauseFrequencyMaxJobs: normalizeNullableRange(
      settings.autoApply.longPauseFrequencyMinJobs,
      settings.autoApply.longPauseFrequencyMaxJobs,
      { minBound: 1, maxBound: 50 }
    ).max,
    longPauseMinSec: normalizeNullableRange(
      settings.autoApply.longPauseMinSec,
      settings.autoApply.longPauseMaxSec,
      { minBound: 0, maxBound: 1800 }
    ).min,
    longPauseMaxSec: normalizeNullableRange(
      settings.autoApply.longPauseMinSec,
      settings.autoApply.longPauseMaxSec,
      { minBound: 0, maxBound: 1800 }
    ).max
  },
  discovery: {
    ...settings.discovery,
    keywords: normalizeDistinctList(settings.discovery.keywords),
    locations: normalizeDistinctList(settings.discovery.locations),
    employmentTypes: normalizeDistinctList(settings.discovery.employmentTypes),
    experienceLevels: normalizeDistinctList(settings.discovery.experienceLevels),
    skipKeywords: normalizeDistinctList(settings.discovery.skipKeywords)
  },
  queue: {
    ...settings.queue,
    targetKeywords: normalizeDistinctList(settings.queue.targetKeywords),
    targetLocations: normalizeDistinctList(settings.queue.targetLocations),
    blockedCompanies: normalizeDistinctList(settings.queue.blockedCompanies)
  },
  scheduler: {
    ...settings.scheduler
  },
  applyLimits: {
    ...settings.applyLimits
  },
  scoringRules: {
    ...settings.scoringRules
  },
  subscriptionFlags: {
    ...settings.subscriptionFlags
  }
});
