import type { UsersService } from './users.service';
import { asyncHandler } from '../lib/http';
import { profileUpdateSchema } from './users.schemas';

export const createUsersController = (usersService: UsersService) => ({
  getProfile: asyncHandler(async (req, res) => {
    const profile = await usersService.getProfile(req.auth!.sub);
    res.json(profile);
  }),

  updateProfile: asyncHandler(async (req, res) => {
    const payload = profileUpdateSchema.parse(req.body);
    const profile = await usersService.updateProfile(req.auth!.sub, payload);
    res.json(profile);
  })
});
