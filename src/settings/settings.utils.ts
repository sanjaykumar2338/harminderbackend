import type { SupportedPlatform, UserSettings } from '../types/domain';
import { normalizeDistinctList } from '../lib/normalize';
import { nowIso } from '../lib/time';

const ALLOWED_PLATFORMS: SupportedPlatform[] = ['linkedin', 'indeed', 'greenhouse', 'lever'];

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
      mode: 'manual_review'
    },
    discovery: {
      keywords: [],
      locations: [],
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
    enabled: settings.autoApply.enabled === true,
    requireManualReview: settings.autoApply.requireManualReview !== false,
    mode: settings.autoApply.mode === 'placeholder' ? 'placeholder' : 'manual_review'
  },
  discovery: {
    ...settings.discovery,
    keywords: normalizeDistinctList(settings.discovery.keywords),
    locations: normalizeDistinctList(settings.discovery.locations)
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
