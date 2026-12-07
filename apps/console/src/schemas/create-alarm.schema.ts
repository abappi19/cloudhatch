import { z } from 'zod'

export const COMPARISONS = ['>', '>=', '<', '<='] as const

export const createAlarmSchema = z.object({
  name: z.string().trim().min(1, 'Enter a name.').max(255),
  resourceId: z.string().min(1, 'Pick an instance.'),
  metric: z.enum(['cpu', 'memory', 'disk', 'network_in', 'network_out']),
  comparison: z.enum(COMPARISONS),
  threshold: z.number({ error: 'Enter a number.' }),
  periodSeconds: z.number({ error: 'Enter seconds.' }).int().min(60).max(86400),
  evaluationPeriods: z.number({ error: 'Enter a count.' }).int().min(1).max(100),
  webhookUrl: z.string().regex(/^(https?:\/\/.+)?$/, 'Use an http:// or https:// address, or leave it empty.'),
})

export type CreateAlarmValues = z.infer<typeof createAlarmSchema>
