import type { JobRecord, PriorityTier, UserSettings } from '../types/domain';
import { normalizeText } from '../lib/normalize';

export interface QueuePriorityResult {
  score: number;
  tier: PriorityTier;
  matchedSignals: string[];
  filteredReason: string | null;
}

const isRemoteJob = (job: JobRecord) => {
  const location = normalizeText(job.location);
  const workplace = normalizeText(job.workplaceType);
  return location.includes('remote') || workplace.includes('remote');
};

const getWorkplaceMode = (job: JobRecord) => {
  const location = normalizeText(job.location);
  const workplace = normalizeText(job.workplaceType);
  const text = `${location} ${workplace}`.trim();
  if (!text) return 'unknown';
  if (text.includes('remote')) return 'remote';
  if (text.includes('hybrid')) return 'hybrid';
  if (text.includes('on-site') || text.includes('onsite') || text.includes('on site')) return 'onsite';
  return 'onsite';
};

const uniqueByNormalizedValue = (values: string[] = []) => {
  const seen = new Set();
  const output: string[] = [];
  values.forEach((value) => {
    const normalized = normalizeText(value);
    if (!normalized || seen.has(normalized)) return;
    seen.add(normalized);
    output.push(value);
  });
  return output;
};

const buildTier = (score: number): PriorityTier => {
  if (score >= 80) return 'high';
  if (score >= 55) return 'medium';
  return 'low';
};

export const calculateQueuePriority = (job: JobRecord, settings: UserSettings): QueuePriorityResult => {
  const jobText = normalizeText(
    [job.title, job.company, job.location, job.descriptionSnippet, job.employmentType, job.workplaceType].join(' ')
  );
  const matchedSignals: string[] = [];
  const workplaceMode = getWorkplaceMode(job);
  const addSignal = (signal: string) => {
    if (!matchedSignals.includes(signal)) matchedSignals.push(signal);
  };

  if (!settings.platformsEnabled.includes(job.platform)) {
    return {
      score: 0,
      tier: 'low',
      matchedSignals: [],
      filteredReason: `platform_disabled:${job.platform}`
    };
  }

  const blockedCompany = settings.queue.blockedCompanies.find((company) =>
    normalizeText(job.company).includes(normalizeText(company))
  );
  if (blockedCompany) {
    return {
      score: 0,
      tier: 'low',
      matchedSignals: [],
      filteredReason: `blocked_company:${blockedCompany}`
    };
  }

  if (settings.discovery.easyApplyOnly && !job.isEasyApply) {
    return {
      score: 0,
      tier: 'low',
      matchedSignals: [],
      filteredReason: 'easy_apply_only'
    };
  }

  if (settings.discovery.remoteOnly && !isRemoteJob(job)) {
    return {
      score: 0,
      tier: 'low',
      matchedSignals: [],
      filteredReason: 'remote_only'
    };
  }

  if (workplaceMode !== 'unknown' && settings.workplacePreferences[workplaceMode] === false) {
    return {
      score: 0,
      tier: 'low',
      matchedSignals: [],
      filteredReason: `workplace_preference:${workplaceMode}`
    };
  }

  let score = 35;

  if (job.isEasyApply && settings.queue.prioritizeEasyApply) {
    score += settings.scoringRules.easyApplyWeight;
    addSignal('easy_apply');
  }

  const keywordPool = uniqueByNormalizedValue([
    ...settings.targetJobKeywords,
    ...settings.discovery.keywords,
    ...settings.queue.targetKeywords
  ]);
  keywordPool.forEach((keyword) => {
    const normalized = normalizeText(keyword);
    if (normalized && jobText.includes(normalized)) {
      score += settings.scoringRules.keywordWeight;
      addSignal(`keyword:${keyword}`);
    }
  });

  const locationPool = uniqueByNormalizedValue([
    ...settings.preferredLocations,
    ...settings.discovery.locations,
    ...settings.queue.targetLocations
  ]);
  locationPool.forEach((location) => {
    const normalized = normalizeText(location);
    if (!normalized) return;
    if (normalizeText(job.location).includes(normalized) || (normalized === 'remote' && isRemoteJob(job))) {
      score += settings.scoringRules.locationWeight;
      addSignal(`location:${location}`);
    }
  });

  if (workplaceMode !== 'unknown' && settings.workplacePreferences[workplaceMode]) {
    score += settings.scoringRules.workplaceWeight;
    addSignal(`workplace:${workplaceMode}`);
  }

  const ageHours = Math.max(0, (Date.now() - Date.parse(job.discoveredAt)) / (1000 * 60 * 60));
  const freshnessBonus = Math.max(0, settings.scoringRules.recencyWeight - Math.floor(ageHours / 6));
  if (freshnessBonus > 0) {
    score += freshnessBonus;
    addSignal('fresh_discovery');
  }

  return {
    score,
    tier: buildTier(score),
    matchedSignals,
    filteredReason: null
  };
};
