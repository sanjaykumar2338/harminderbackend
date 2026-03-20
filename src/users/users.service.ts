import type { ProfileRepository, UserRepository } from '../lib/repositories';
import { HttpError } from '../lib/errors';
import { nowIso } from '../lib/time';
import { createDefaultProfile, sanitizeExperience } from './profile.utils';

interface UpdateProfileInput {
  fullName?: string;
  email?: string;
  phone?: string;
  city?: string;
  experience?: {
    totalYears?: number | null;
    fallbackYears?: number | null;
    useFallbackForSkills?: boolean;
  };
}

export class UsersService {
  constructor(
    private readonly users: UserRepository,
    private readonly profiles: ProfileRepository
  ) {}

  async getProfile(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new HttpError(404, 'User not found');
    return (await this.profiles.getByUserId(userId)) || createDefaultProfile(user);
  }

  async updateProfile(userId: string, input: UpdateProfileInput) {
    const user = await this.users.findById(userId);
    if (!user) throw new HttpError(404, 'User not found');

    const existing = (await this.profiles.getByUserId(userId)) || createDefaultProfile(user);
    const profile = {
      ...existing,
      fullName: input.fullName !== undefined ? input.fullName.trim() : existing.fullName,
      email: input.email !== undefined ? input.email.trim() : existing.email,
      phone: input.phone !== undefined ? input.phone.trim() : existing.phone,
      city: input.city !== undefined ? input.city.trim() : existing.city,
      experience: input.experience
        ? sanitizeExperience({
            ...existing.experience,
            ...input.experience
          })
        : existing.experience,
      updatedAt: nowIso()
    };

    return this.profiles.upsert(profile);
  }
}
