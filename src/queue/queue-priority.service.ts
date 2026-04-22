import type { JobRecord, PriorityTier, UserProfile, UserSettings } from '../types/domain';
import { normalizeText } from '../lib/normalize';

export interface QueuePriorityResult {
  score: number;
  tier: PriorityTier;
  matchedSignals: string[];
  filteredReason: string | null;
}

interface ExperienceRange {
  min: number;
  max: number | null;
  source: string;
}

const EXPERIENCE_LEVEL_YEAR_RANGES: Record<string, { min: number; max: number | null }> = {
  internship: { min: 0, max: 1 },
  entry_level: { min: 0, max: 2 },
  associate: { min: 1, max: 4 },
  mid_senior_level: { min: 3, max: 7 },
  director: { min: 7, max: 12 },
  executive: { min: 10, max: null }
};

const ALIASED_EXPERIENCE_LEVELS: Array<[RegExp, string]> = [
  [/\bintern(ship)?\b/, 'internship'],
  [/\bentry[\s-]?level\b|\bjunior\b/, 'entry_level'],
  [/\bassociate\b/, 'associate'],
  [/\bmid[\s-]?senior\b|\bmid level\b|\bsenior\b|\blead\b|\bstaff\b|\bprincipal\b/, 'mid_senior_level'],
  [/\bdirector\b|\bhead\b/, 'director'],
  [/\bexecutive\b|\bvp\b|\bvice president\b|\bcxo\b|\bchief\b/, 'executive']
];

const ALIASED_EMPLOYMENT_TYPES: Array<[RegExp, string]> = [
  [/\bfull[\s-]?time\b/, 'full_time'],
  [/\bpart[\s-]?time\b/, 'part_time'],
  [/\bcontract(or)?\b|\btemp(orary)?\b|\bfreelance\b/, 'contract'],
  [/\bintern(ship)?\b/, 'internship']
];

const REQUIRED_EXPERIENCE_PATTERNS = [
  /(\d{1,2})\s*(?:to|-)\s*(\d{1,2})\s*(?:\+)?\s*(?:years?|yrs?)/i,
  /(?:minimum|min\.?)\s*(?:of)?\s*(\d{1,2})\s*(?:\+)?\s*(?:years?|yrs?)/i,
  /(\d{1,2})\s*(?:\+|plus)\s*(?:years?|yrs?)/i,
  /(\d{1,2})\s*(?:years?|yrs?)\s+of\s+experience/i
] as const;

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
  const seen = new Set<string>();
  const output: string[] = [];
  values.forEach((value) => {
    const cleaned = (value || '').toString().trim();
    const normalized = normalizeText(cleaned);
    if (!cleaned || !normalized || seen.has(normalized)) return;
    seen.add(normalized);
    output.push(cleaned);
  });
  return output;
};

const buildTier = (score: number): PriorityTier => {
  if (score >= 95) return 'high';
  if (score >= 60) return 'medium';
  return 'low';
};

const resolvePostingAgeHours = (job: JobRecord) => {
  const postedLabel = normalizeText(job.metadata?.postedLabel || '');
  if (postedLabel) {
    if (
      postedLabel.includes('just now') ||
      postedLabel.includes('moments ago') ||
      postedLabel.includes('today')
    ) {
      return 0;
    }

    const match = postedLabel.match(/(\d+)\s*(minute|min|hour|hr|day|week|month)/);
    if (match) {
      const quantity = Number(match[1]);
      const unit = match[2];
      if (Number.isFinite(quantity) && quantity >= 0) {
        if (unit.startsWith('min')) return quantity / 60;
        if (unit.startsWith('hour') || unit === 'hr') return quantity;
        if (unit.startsWith('day')) return quantity * 24;
        if (unit.startsWith('week')) return quantity * 24 * 7;
        if (unit.startsWith('month')) return quantity * 24 * 30;
      }
    }
  }

  const discoveredAtMs = Date.parse(job.discoveredAt);
  if (!Number.isFinite(discoveredAtMs)) return 0;
  return Math.max(0, (Date.now() - discoveredAtMs) / (1000 * 60 * 60));
};

const normalizeDiscoveryKey = (value: string | null | undefined) =>
  normalizeText(value || '')
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '');

const canonicalizeEmploymentType = (value: string | null | undefined) => {
  const normalized = normalizeText(value || '');
  if (!normalized) return '';
  const alias = ALIASED_EMPLOYMENT_TYPES.find(([pattern]) => pattern.test(normalized));
  if (alias) return alias[1];
  return normalizeDiscoveryKey(normalized);
};

const canonicalizeExperienceLevel = (value: string | null | undefined) => {
  const normalized = normalizeText(value || '');
  if (!normalized) return '';
  const directKey = normalizeDiscoveryKey(normalized);
  if (EXPERIENCE_LEVEL_YEAR_RANGES[directKey]) return directKey;
  const alias = ALIASED_EXPERIENCE_LEVELS.find(([pattern]) => pattern.test(normalized));
  if (alias) return alias[1];
  return directKey;
};

const resolveExperienceLevelFromJob = (job: JobRecord) => {
  const metadataLevel =
    job.metadata?.experienceLevelKey ||
    job.metadata?.experienceLevel ||
    job.metadata?.sourceLabel ||
    '';
  const direct = canonicalizeExperienceLevel(String(metadataLevel || ''));
  if (direct) return direct;

  const titleAndDescription = normalizeText(
    [job.title, job.descriptionSnippet, String(job.metadata?.detailTextPreview || '')].join(' ')
  );
  const alias = ALIASED_EXPERIENCE_LEVELS.find(([pattern]) => pattern.test(titleAndDescription));
  return alias?.[1] || '';
};

const resolveExperienceRangeFromLevel = (job: JobRecord): ExperienceRange | null => {
  const key = resolveExperienceLevelFromJob(job);
  if (!key || !EXPERIENCE_LEVEL_YEAR_RANGES[key]) return null;
  return {
    ...EXPERIENCE_LEVEL_YEAR_RANGES[key],
    source: `experience_level:${key}`
  };
};

const resolveRequiredExperienceRange = (job: JobRecord): ExperienceRange | null => {
  const text = normalizeText(
    [
      job.title,
      job.descriptionSnippet,
      String(job.metadata?.detailTextPreview || ''),
      String(job.metadata?.experienceLevel || '')
    ].join(' ')
  );

  for (const pattern of REQUIRED_EXPERIENCE_PATTERNS) {
    const match = text.match(pattern);
    if (!match) continue;
    const min = Number(match[1]);
    const max = match[2] ? Number(match[2]) : null;
    if (!Number.isFinite(min) || min < 0) continue;
    return {
      min: Math.max(0, Math.floor(min)),
      max: Number.isFinite(max) && (max as number) >= min ? Math.floor(max as number) : null,
      source: 'explicit_experience'
    };
  }

  return resolveExperienceRangeFromLevel(job);
};

const getUserExperienceYears = (profile: UserProfile | null | undefined) => {
  const totalYears = Number(profile?.experience?.totalYears);
  if (Number.isFinite(totalYears) && totalYears >= 0) return Math.floor(totalYears);
  const fallbackYears = Number(profile?.experience?.fallbackYears);
  if (Number.isFinite(fallbackYears) && fallbackYears >= 0) return Math.floor(fallbackYears);
  return null;
};

const computeExperienceScore = (
  job: JobRecord,
  settings: UserSettings,
  profile: UserProfile | null | undefined,
  addSignal: (signal: string) => void
) => {
  const range = resolveRequiredExperienceRange(job);
  const userYears = getUserExperienceYears(profile);
  const configuredLevels = uniqueByNormalizedValue(settings.discovery.experienceLevels || []).map((value) =>
    canonicalizeExperienceLevel(value)
  );
  const jobExperienceLevel = resolveExperienceLevelFromJob(job);
  const experienceWeight = settings.scoringRules.experienceWeight;

  let scoreDelta = 0;

  if (configuredLevels.length && jobExperienceLevel && configuredLevels.includes(jobExperienceLevel)) {
    scoreDelta += Math.max(1, Math.floor(experienceWeight / 2));
    addSignal(`experience_level:${jobExperienceLevel}`);
  }

  if (!range || userYears === null) {
    return scoreDelta;
  }

  if (userYears >= range.min) {
    if (range.max !== null && userYears > range.max + 5) {
      scoreDelta += Math.max(1, Math.floor(experienceWeight / 3));
      addSignal(`experience_over:${userYears}y`);
      return scoreDelta;
    }
    scoreDelta += experienceWeight;
    addSignal(`experience_match:${range.min}${range.max !== null ? `-${range.max}` : '+'}y`);
    return scoreDelta;
  }

  if (userYears + 1 >= range.min) {
    scoreDelta += Math.max(1, Math.floor(experienceWeight / 2));
    addSignal(`experience_close:${userYears}y`);
    return scoreDelta;
  }

  scoreDelta -= Math.max(2, Math.ceil(experienceWeight * 0.75));
  addSignal(`experience_below:${range.min}y`);
  return scoreDelta;
};

const computeEmploymentTypeScore = (
  job: JobRecord,
  settings: UserSettings,
  addSignal: (signal: string) => void
) => {
  const preferredTypes = uniqueByNormalizedValue(settings.discovery.employmentTypes || []).map((value) =>
    canonicalizeEmploymentType(value)
  );
  if (!preferredTypes.length) return 0;

  const jobType = canonicalizeEmploymentType(
    String(job.metadata?.employmentTypeKey || job.employmentType || job.descriptionSnippet || '')
  );
  if (!jobType) return 0;

  if (preferredTypes.includes(jobType)) {
    addSignal(`employment_type:${jobType}`);
    return settings.scoringRules.employmentTypeWeight;
  }

  return -Math.max(1, Math.floor(settings.scoringRules.employmentTypeWeight / 2));
};

const computeKeywordScore = (job: JobRecord, settings: UserSettings, addSignal: (signal: string) => void) => {
  const titleText = normalizeText(job.title);
  const companyText = normalizeText(job.company);
  const descriptionText = normalizeText(
    [job.descriptionSnippet, String(job.metadata?.detailTextPreview || '')].join(' ')
  );
  const keywordPool = uniqueByNormalizedValue([
    ...settings.targetJobKeywords,
    ...settings.discovery.keywords,
    ...settings.queue.targetKeywords
  ]);

  let score = 0;
  let keywordMatches = 0;
  for (const keyword of keywordPool) {
    if (keywordMatches >= 4) break;
    const normalized = normalizeText(keyword);
    if (!normalized) continue;
    if (titleText.includes(normalized)) {
      score += settings.scoringRules.keywordWeight + 4;
      addSignal(`keyword_title:${keyword}`);
      keywordMatches += 1;
      continue;
    }
    if (descriptionText.includes(normalized)) {
      score += Math.max(2, Math.floor(settings.scoringRules.keywordWeight / 2));
      addSignal(`keyword:${keyword}`);
      keywordMatches += 1;
      continue;
    }
    if (companyText.includes(normalized)) {
      score += Math.max(1, Math.floor(settings.scoringRules.keywordWeight / 3));
      addSignal(`company:${keyword}`);
      keywordMatches += 1;
    }
  }
  return score;
};

export const calculateQueuePriority = (
  job: JobRecord,
  settings: UserSettings,
  profile: UserProfile | null | undefined = null
): QueuePriorityResult => {
  const jobText = normalizeText(
    [
      job.title,
      job.company,
      job.location,
      job.descriptionSnippet,
      job.employmentType,
      job.workplaceType,
      String(job.metadata?.detailTextPreview || ''),
      String(job.metadata?.experienceLevel || '')
    ].join(' ')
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

  let score = 28;

  if (job.isEasyApply && settings.queue.prioritizeEasyApply) {
    score += settings.scoringRules.easyApplyWeight;
    addSignal('easy_apply');
  }

  score += computeKeywordScore(job, settings, addSignal);

  const locationPool = uniqueByNormalizedValue([
    ...settings.preferredLocations,
    ...settings.discovery.locations,
    ...settings.queue.targetLocations
  ]);
  let locationMatched = false;
  locationPool.forEach((location) => {
    if (locationMatched) return;
    const normalized = normalizeText(location);
    if (!normalized) return;
    if (normalizeText(job.location).includes(normalized) || (normalized === 'remote' && isRemoteJob(job))) {
      score += settings.scoringRules.locationWeight;
      addSignal(`location:${location}`);
      locationMatched = true;
    }
  });

  score += computeExperienceScore(job, settings, profile, addSignal);
  score += computeEmploymentTypeScore(job, settings, addSignal);

  if (workplaceMode !== 'unknown' && settings.workplacePreferences[workplaceMode]) {
    score += settings.scoringRules.workplaceWeight;
    addSignal(`workplace:${workplaceMode}`);
  }

  const metadataSignals = Array.isArray(job.metadata?.matchedSignals)
    ? job.metadata.matchedSignals.map((value) => normalizeText(String(value || ''))).filter(Boolean)
    : [];
  if (metadataSignals.includes('keyword')) {
    score += 4;
    addSignal('discovery_keyword_match');
  }
  if (metadataSignals.includes('location')) {
    score += 3;
    addSignal('discovery_location_match');
  }
  if (metadataSignals.includes('employment_type')) {
    score += 3;
    addSignal('discovery_employment_type_match');
  }
  if (metadataSignals.includes('experience_level')) {
    score += 3;
    addSignal('discovery_experience_level_match');
  }

  const ageHours = resolvePostingAgeHours(job);
  const freshnessBonus = Math.max(0, settings.scoringRules.recencyWeight - Math.floor(ageHours / 6));
  if (freshnessBonus > 0) {
    score += freshnessBonus;
    addSignal('fresh_discovery');
  }

  if (jobText.includes('visa sponsorship') || jobText.includes('security clearance')) {
    score -= 6;
    addSignal('special_requirement');
  }

  score = Math.max(0, Math.round(score));

  return {
    score,
    tier: buildTier(score),
    matchedSignals,
    filteredReason: null
  };
};
