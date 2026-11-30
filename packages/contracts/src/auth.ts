import { z } from 'zod';
import { idSchema } from './common.js';
import { meSchema } from './users.js';

export const countrySchema = z.enum(['PT', 'BD']);
export type Country = z.infer<typeof countrySchema>;

export const phoneInputSchema = z.object({
  country: countrySchema,
  /** National number as the person types it, for example "912 345 678". */
  number: z.string().trim().min(6).max(20),
});

export const otpRequestBodySchema = phoneInputSchema;
export const otpRequestResponseSchema = z.object({
  challengeId: idSchema,
  expiresInSec: z.number().int(),
  resendInSec: z.number().int(),
  /** Only present in local development when DEV_OTP_ECHO=true. Never in production. */
  devCode: z.string().optional(),
});
export type OtpRequestResponse = z.infer<typeof otpRequestResponseSchema>;

export const otpVerifyBodySchema = phoneInputSchema.extend({
  challengeId: idSchema,
  code: z.string().regex(/^\d{6}$/, 'Code must be 6 digits'),
});

export const authResponseSchema = z.object({
  accessToken: z.string(),
  expiresInSec: z.number().int(),
  isNewUser: z.boolean(),
  user: meSchema,
});
export type AuthResponse = z.infer<typeof authResponseSchema>;

export const refreshResponseSchema = z.object({
  accessToken: z.string(),
  expiresInSec: z.number().int(),
});
export type RefreshResponse = z.infer<typeof refreshResponseSchema>;
