import { z } from 'zod'

import { SCAN_ACTIONS, SCAN_ENTITY_TYPES } from './scan.js'

export const idempotencyKeySchema = z
  .string()
  .trim()
  .min(8)
  .max(128)
  .regex(/^[A-Za-z0-9._:-]+$/)

export const deviceIdSchema = z.string().trim().min(8).max(128)

export const mobileLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
  deviceId: deviceIdSchema,
  model: z.string().trim().max(120).optional(),
  appVersion: z.string().trim().max(40).optional(),
  pin: z.string().regex(/^\d{4,8}$/).optional(),
  cfTurnstileToken: z.string().optional(),
})

export const mobileRefreshSchema = z.object({
  refreshToken: z.string().min(10),
  deviceId: deviceIdSchema,
  appVersion: z.string().trim().max(40).optional(),
})

export const offlineMutationSchema = z.object({
  clientId: z.string().uuid().or(z.string().min(8).max(64)),
  clientTimestamp: z.string().datetime(),
  endpoint: z.string().min(1).max(200),
  method: z.enum(['POST', 'PATCH', 'PUT', 'DELETE']),
  body: z.unknown().optional(),
  idempotencyKey: idempotencyKeySchema.optional(),
})

export const syncDeltaQuerySchema = z.object({
  cursor: z.string().max(200).optional(),
  limit: z.coerce.number().int().min(1).max(200).optional(),
})

export const pushRegisterSchema = z.object({
  token: z.string().min(10).max(512),
  platform: z.enum(['android', 'ios']).default('android'),
  deviceId: deviceIdSchema.optional(),
})

export const callMetaSchema = z.object({
  orderId: z.string().min(1),
  attemptId: z.string().optional(),
  startedAt: z.string().datetime().optional(),
  endedAt: z.string().datetime().optional(),
  durationMs: z.number().int().min(0).max(86_400_000).optional(),
  dialedNumberHash: z.string().min(8).max(128).optional(),
  outcome: z.string().max(64).optional(),
})

export const scanResolveBodySchema = z.object({
  raw: z.string().min(1).max(500),
  context: z
    .enum(['pack', 'pick', 'putaway', 'manifest', 'returns', 'pickup', 'count', 'default'])
    .optional(),
})

export const scanResolveResponseSchema = z.object({
  entityType: z.enum(SCAN_ENTITY_TYPES),
  id: z.string().optional(),
  label: z.string().optional(),
  status: z.string().optional(),
  allowedActions: z.array(z.enum(SCAN_ACTIONS)),
  message: z.string().optional(),
  meta: z.record(z.union([z.string(), z.number(), z.boolean(), z.null()])).optional(),
})

export const setMobilePinSchema = z.object({
  pin: z.string().regex(/^\d{4,8}$/),
  currentPassword: z.string().min(1).optional(),
})

export type MobileLoginInput = z.infer<typeof mobileLoginSchema>
export type OfflineMutationInput = z.infer<typeof offlineMutationSchema>
export type CallMetaInput = z.infer<typeof callMetaSchema>
