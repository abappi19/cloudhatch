import { z } from 'zod'

export const createSecretSchema = z.object({
  name: z.string().regex(/^[A-Za-z0-9/_+=.@-]{1,256}$/, 'Use letters, digits and / _ + = . @ -, such as db/password.'),
  description: z.string().max(1024),
  value: z.string().min(1, 'Enter the value.'),
})

export const secretValueSchema = z.object({ value: z.string().min(1, 'Enter the new value.') })

export type CreateSecretValues = z.infer<typeof createSecretSchema>
export type SecretValue = z.infer<typeof secretValueSchema>
