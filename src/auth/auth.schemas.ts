import { z } from 'zod';

const emailField = z.string().trim().email();
const passwordField = z.string().min(8).max(128);

export const registerSchema = z.object({
  email: emailField,
  password: passwordField,
  fullName: z.string().trim().min(1).max(120).optional()
});

export const loginSchema = z.object({
  email: emailField,
  password: passwordField
});
