import { z } from 'zod'

export const createUserSchema = z.object({
  username: z.string().regex(/^[a-z0-9][a-z0-9._-]{1,62}$/, 'Use 2 to 63 lowercase letters, digits, dots, dashes and underscores.'),
  password: z.string().min(12, 'Use at least 12 characters.'),
  admin: z.boolean(),
})

export type CreateUserValues = z.infer<typeof createUserSchema>
