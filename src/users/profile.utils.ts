import type { UserProfile, UserRecord } from '../types/domain';
import { clampNullableInt } from '../lib/normalize';
import { nowIso } from '../lib/time';

export const createDefaultProfile = (user: UserRecord, fullName = ''): UserProfile => {
  const stamp = nowIso();
  return {
    userId: user.id,
    fullName,
    email: user.email,
    phone: '',
    city: '',
    experience: {
      totalYears: null,
      fallbackYears: null,
      useFallbackForSkills: false
    },
    createdAt: stamp,
    updatedAt: stamp
  };
};

export const sanitizeExperience = (experience: Partial<UserProfile['experience']> | undefined) => ({
  totalYears: clampNullableInt(experience?.totalYears ?? null, 0, 99),
  fallbackYears: clampNullableInt(experience?.fallbackYears ?? null, 0, 99),
  useFallbackForSkills: Boolean(experience?.useFallbackForSkills)
});
