import { z } from 'zod'

export const createDnsZoneSchema = z.object({
  name: z
    .string()
    .trim()
    .toLowerCase()
    .regex(/^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$/, 'Use a domain such as example.org, without a trailing dot.'),
})

export type CreateDnsZoneValues = z.infer<typeof createDnsZoneSchema>
