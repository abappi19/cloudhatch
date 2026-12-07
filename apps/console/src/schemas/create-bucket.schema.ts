import { z } from 'zod'

export const createBucketSchema = z.object({
  name: z.string().regex(/^[a-z0-9][a-z0-9-]{1,61}[a-z0-9]$/, 'Use 3 to 63 lowercase letters, digits and -, starting and ending with a letter or digit.'),
  public: z.boolean(),
  // 0 keeps objects until they're deleted.
  expireDays: z.number({ error: 'Enter a number of days, or 0.' }).int().min(0).max(36500),
})

export type CreateBucketValues = z.infer<typeof createBucketSchema>
