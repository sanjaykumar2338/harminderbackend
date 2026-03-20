import type { AuthService } from './auth.service';
import { asyncHandler } from '../lib/http';
import { loginSchema, registerSchema } from './auth.schemas';

export const createAuthController = (authService: AuthService) => ({
  register: asyncHandler(async (req, res) => {
    const payload = registerSchema.parse(req.body);
    const result = await authService.register(payload);
    res.status(201).json(result);
  }),

  login: asyncHandler(async (req, res) => {
    const payload = loginSchema.parse(req.body);
    const result = await authService.login(payload);
    res.json(result);
  }),

  me: asyncHandler(async (req, res) => {
    const result = await authService.getMe(req.auth!.sub);
    res.json(result);
  })
});
