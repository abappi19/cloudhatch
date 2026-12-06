import { z } from 'zod'

export const apiTokenSchema = z.object({
  name: z.string().trim().min(1, 'Name the token, such as laptop or ci.').max(64),
  expiresInDays: z.number({ error: 'Enter a number of days.' }).int().min(1).max(3650),
})

export type ApiTokenValues = z.infer<typeof apiTokenSchema>
