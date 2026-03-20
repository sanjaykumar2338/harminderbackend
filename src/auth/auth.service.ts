import type { AppConfig } from '../config';
import { HttpError } from '../lib/errors';
import { signAuthToken } from '../lib/jwt';
import { createId } from '../lib/ids';
import { normalizeEmail } from '../lib/normalize';
import { hashPassword, verifyPassword } from '../lib/password';
import { nowIso } from '../lib/time';
import type { ProfileRepository, SettingsRepository, UserRepository } from '../lib/repositories';
import { createDefaultSettings } from '../settings/settings.utils';
import { createDefaultProfile } from '../users/profile.utils';

interface RegisterInput {
  email: string;
  password: string;
  fullName?: string;
}

interface LoginInput {
  email: string;
  password: string;
}

export class AuthService {
  constructor(
    private readonly config: AppConfig,
    private readonly users: UserRepository,
    private readonly profiles: ProfileRepository,
    private readonly settings: SettingsRepository
  ) {}

  async register(input: RegisterInput) {
    const email = normalizeEmail(input.email);
    const existing = await this.users.findByEmail(email);
    if (existing) {
      throw new HttpError(409, 'An account with this email already exists');
    }

    const stamp = nowIso();
    const user = await this.users.create({
      id: createId('usr'),
      email,
      passwordHash: await hashPassword(input.password),
      createdAt: stamp,
      updatedAt: stamp
    });

    const profile = await this.profiles.upsert(createDefaultProfile(user, input.fullName?.trim() || ''));
    const settings = await this.settings.upsert(createDefaultSettings(user.id));

    return this.buildAuthResponse(user.id, user.email, profile, settings);
  }

  async login(input: LoginInput) {
    const email = normalizeEmail(input.email);
    const user = await this.users.findByEmail(email);
    if (!user) {
      throw new HttpError(401, 'Invalid email or password');
    }

    const validPassword = await verifyPassword(input.password, user.passwordHash);
    if (!validPassword) {
      throw new HttpError(401, 'Invalid email or password');
    }

    const profile = (await this.profiles.getByUserId(user.id)) || createDefaultProfile(user);
    const settings = (await this.settings.getByUserId(user.id)) || createDefaultSettings(user.id);
    if (!(await this.profiles.getByUserId(user.id))) await this.profiles.upsert(profile);
    if (!(await this.settings.getByUserId(user.id))) await this.settings.upsert(settings);

    return this.buildAuthResponse(user.id, user.email, profile, settings);
  }

  async getMe(userId: string) {
    const user = await this.users.findById(userId);
    if (!user) throw new HttpError(404, 'User not found');
    const profile = (await this.profiles.getByUserId(user.id)) || createDefaultProfile(user);
    const settings = (await this.settings.getByUserId(user.id)) || createDefaultSettings(user.id);
    return {
      user: {
        id: user.id,
        email: user.email,
        createdAt: user.createdAt,
        updatedAt: user.updatedAt
      },
      profile,
      settings
    };
  }

  private buildAuthResponse(
    userId: string,
    email: string,
    profile: Awaited<ReturnType<ProfileRepository['upsert']>>,
    settings: Awaited<ReturnType<SettingsRepository['upsert']>>
  ) {
    return {
      token: signAuthToken({ sub: userId, email }, this.config.jwtSecret),
      user: {
        id: userId,
        email
      },
      profile,
      settings
    };
  }
}
