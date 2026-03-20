import type { LinkedInJobCandidate } from '../types/domain';

export interface DiscoveryAdapter<TInput, TOutput> {
  normalize(input: TInput): TOutput;
}

export class LinkedInDiscoveryAdapter implements DiscoveryAdapter<LinkedInJobCandidate, LinkedInJobCandidate> {
  normalize(input: LinkedInJobCandidate) {
    return {
      sourceJobId: input.sourceJobId?.trim() || undefined,
      sourceUrl: input.sourceUrl?.trim() || input.jobUrl?.trim() || undefined,
      jobUrl: input.jobUrl?.trim() || input.sourceUrl?.trim() || undefined,
      sourcePlatform: 'LinkedIn',
      title: input.title.trim(),
      company: input.company.trim(),
      location: input.location?.trim() || '',
      workplaceType: input.workplaceType?.trim() || '',
      employmentType: input.employmentType?.trim() || '',
      isEasyApply: input.isEasyApply === true,
      discoveredAt: input.discoveredAt?.trim() || undefined,
      postedTimeText: input.postedTimeText?.trim() || undefined,
      descriptionSnippet: input.descriptionSnippet?.trim() || '',
      metadata: {
        ...(input.metadata || {}),
        sourcePlatform: 'LinkedIn',
        postedLabel: input.postedTimeText?.trim() || input.metadata?.postedLabel || null,
        discoveredAtClient: input.discoveredAt?.trim() || input.metadata?.discoveredAtClient || null
      }
    };
  }
}
