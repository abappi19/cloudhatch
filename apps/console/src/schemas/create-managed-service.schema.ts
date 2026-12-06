import { z } from 'zod'

export const ENGINES = ['postgresql', 'valkey', 'nats', 'umami', 'zot'] as const
export const SIZES = ['small', 'medium', 'large'] as const

export const createManagedServiceSchema = z.object({
  engine: z.enum(ENGINES),
  name: z.string().regex(/^[a-z][a-z0-9-]{0,59}$/, 'Use lowercase letters, digits and -, starting with a letter, up to 60 characters.'),
  version: z.string().min(1, 'Enter a version.'),
  size: z.enum(SIZES),
  storageGb: z.number({ error: 'Enter a size in GB.' }).int().min(1).max(4096),
  subnetId: z.string().min(1, 'Pick a subnet.'),
  keepBackups: z.number({ error: 'Enter how many backups to keep.' }).int().min(1).max(365),
})

export type CreateManagedServiceValues = z.infer<typeof createManagedServiceSchema>
