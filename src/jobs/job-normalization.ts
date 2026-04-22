import type { JobRecord, LinkedInJobCandidate } from '../types/domain';
import { createId } from '../lib/ids';
import { normalizeText } from '../lib/normalize';
import { nowIso } from '../lib/time';

export const extractLinkedInJobId = (value: string | null | undefined) => {
  const raw = (value || '').trim();
  if (!raw) return null;
  const directMatch = raw.match(/(\d{5,})/);
  return directMatch ? directMatch[1] : null;
};

const resolveDiscoveryTimestamp = (value: string | null | undefined) => {
  const raw = (value || '').trim();
  if (!raw) return nowIso();
  const stamp = Date.parse(raw);
  return Number.isFinite(stamp) ? new Date(stamp).toISOString() : nowIso();
};

export const normalizeLinkedInJobUrl = (value: string | null | undefined, sourceJobId?: string | null) => {
  const fallbackId = extractLinkedInJobId(sourceJobId || '');
  const raw = (value || '').trim();
  const discoveredId = extractLinkedInJobId(raw) || fallbackId;
  if (discoveredId) return `https://www.linkedin.com/jobs/view/${discoveredId}`;
  return raw || 'https://www.linkedin.com/jobs/';
};

const buildFallbackDuplicateAlias = (candidate: {
  title: string;
  company: string;
  location?: string | null;
}) => {
  const title = normalizeText(candidate.title);
  const company = normalizeText(candidate.company);
  const location = normalizeText(candidate.location || '');
  return `linkedin:${title}|${company}|${location}`;
};

export const buildLinkedInDuplicateAliases = (candidate: {
  sourceJobId?: string | null;
  sourceUrl?: string | null;
  title: string;
  company: string;
  location?: string | null;
}) => {
  const aliases: string[] = [];
  const seen = new Set<string>();
  const append = (value: string | null | undefined) => {
    const key = (value || '').trim();
    if (!key || seen.has(key)) return;
    seen.add(key);
    aliases.push(key);
  };

  const sourceJobId = extractLinkedInJobId(candidate.sourceJobId || candidate.sourceUrl || '');
  if (sourceJobId) {
    append(`linkedin:${sourceJobId}`);
  }

  const normalizedUrl = normalizeLinkedInJobUrl(candidate.sourceUrl, sourceJobId);
  if (normalizedUrl && normalizedUrl !== 'https://www.linkedin.com/jobs/') {
    append(`linkedin:${normalizeText(normalizedUrl)}`);
  }

  append(buildFallbackDuplicateAlias(candidate));
  return aliases;
};

export const buildLinkedInDedupeKey = (candidate: {
  sourceJobId?: string | null;
  sourceUrl?: string | null;
  title: string;
  company: string;
  location?: string | null;
}) => buildLinkedInDuplicateAliases(candidate)[0] || buildFallbackDuplicateAlias(candidate);

export const createLinkedInJobRecord = (userId: string, candidate: LinkedInJobCandidate): JobRecord => {
  const discoveredAt = resolveDiscoveryTimestamp(candidate.discoveredAt);
  const rawJobUrl = candidate.jobUrl || candidate.sourceUrl;
  const sourceJobId = extractLinkedInJobId(candidate.sourceJobId || rawJobUrl || '');
  const sourceUrl = normalizeLinkedInJobUrl(rawJobUrl, sourceJobId);
  return {
    id: createId('job'),
    userId,
    platform: 'linkedin',
    sourceJobId,
    sourceUrl,
    title: candidate.title.trim(),
    company: candidate.company.trim(),
    location: (candidate.location || '').trim(),
    workplaceType: candidate.workplaceType?.trim() || null,
    employmentType: candidate.employmentType?.trim() || null,
    isEasyApply: candidate.isEasyApply === true,
    descriptionSnippet: (candidate.descriptionSnippet || '').trim().slice(0, 4000),
    dedupeKey: buildLinkedInDedupeKey({
      ...candidate,
      sourceUrl
    }),
    metadata: {
      ...(candidate.metadata || {}),
      sourcePlatform: 'LinkedIn',
      postedLabel: candidate.postedTimeText || candidate.metadata?.postedLabel || null,
      discoveredAtClient: candidate.discoveredAt || candidate.metadata?.discoveredAtClient || null
    },
    discoveredAt,
    updatedAt: discoveredAt
  };
};

export const mergeLinkedInJobRecord = (existing: JobRecord, candidate: LinkedInJobCandidate): JobRecord => {
  const rawJobUrl = candidate.jobUrl || candidate.sourceUrl;
  const sourceJobId = extractLinkedInJobId(candidate.sourceJobId || rawJobUrl || '') || existing.sourceJobId;
  const sourceUrl = normalizeLinkedInJobUrl(rawJobUrl, sourceJobId || existing.sourceJobId);
  const descriptionSnippet = (candidate.descriptionSnippet || '').trim();
  return {
    ...existing,
    sourceJobId,
    sourceUrl,
    title: candidate.title?.trim() || existing.title,
    company: candidate.company?.trim() || existing.company,
    location: candidate.location?.trim() || existing.location,
    workplaceType: candidate.workplaceType?.trim() || existing.workplaceType,
    employmentType: candidate.employmentType?.trim() || existing.employmentType,
    isEasyApply: existing.isEasyApply || candidate.isEasyApply === true,
    descriptionSnippet:
      descriptionSnippet.length > existing.descriptionSnippet.length ? descriptionSnippet.slice(0, 4000) : existing.descriptionSnippet,
    dedupeKey: buildLinkedInDedupeKey({
      sourceJobId,
      sourceUrl,
      title: candidate.title || existing.title,
      company: candidate.company || existing.company,
      location: candidate.location || existing.location
    }),
    metadata: {
      ...existing.metadata,
      ...(candidate.metadata || {}),
      sourcePlatform: 'LinkedIn',
      postedLabel: candidate.postedTimeText || candidate.metadata?.postedLabel || existing.metadata?.postedLabel || null,
      discoveredAtClient:
        candidate.discoveredAt || candidate.metadata?.discoveredAtClient || existing.metadata?.discoveredAtClient || null
    },
    updatedAt: nowIso()
  };
};
