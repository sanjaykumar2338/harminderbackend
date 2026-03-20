import { z } from 'zod';

export const profileUpdateSchema = z.object({
  fullName: z.string().trim().max(120).optional(),
  email: z.string().trim().email().optional(),
  phone: z.string().trim().max(40).optional(),
  city: z.string().trim().max(120).optional(),
  experience: z
    .object({
      totalYears: z.number().int().min(0).max(99).nullable().optional(),
      fallbackYears: z.number().int().min(0).max(99).nullable().optional(),
      useFallbackForSkills: z.boolean().optional()
    })
    .optional()
});
