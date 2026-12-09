import { z } from 'zod'

export const HOURS_PATTERN = /^([01][0-9]|2[0-3]):[0-5][0-9]$/

const dayHoursSchema = z.object({
  open: z.string().regex(HOURS_PATTERN),
  close: z
    .string()
    .regex(HOURS_PATTERN)
    .or(z.literal('24:00')),
})

export const openingHoursSchema = z
  .object({
    senin: dayHoursSchema.optional(),
    selasa: dayHoursSchema.optional(),
    rabu: dayHoursSchema.optional(),
    kamis: dayHoursSchema.optional(),
    jumat: dayHoursSchema.optional(),
    sabtu: dayHoursSchema.optional(),
    minggu: dayHoursSchema.optional(),
  })
  .strict()

export const remoteSettingsInputSchema = z
  .object({
    online_ordering_enabled: z.boolean(),
    opening_hours: openingHoursSchema,
    max_active_online_orders: z.number().int().min(1).max(200),
    pickup_hold_minutes: z.number().int().min(1).max(240),
    prep_estimate_minutes: z.number().int().min(1).max(240),
    // Persen, boleh desimal (mis. 1.5); 0 = tidak dipungut.
    tax_percentage: z.number().min(0).max(20),
  })
  .strict()

export type RemoteSettingsInput = z.infer<typeof remoteSettingsInputSchema>
