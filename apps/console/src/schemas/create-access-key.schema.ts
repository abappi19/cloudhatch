import { z } from 'zod'

export const createAccessKeySchema = z.object({ name: z.string().trim().max(64, 'Use up to 64 characters.') })

export type CreateAccessKeyValues = z.infer<typeof createAccessKeySchema>
