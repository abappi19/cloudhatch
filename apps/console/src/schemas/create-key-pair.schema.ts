import { z } from 'zod'

export const createKeyPairSchema = z.object({
  name: z.string().regex(/^[A-Za-z0-9._-]{1,255}$/, 'Use letters, digits, dots, dashes and underscores.'),
  // Empty makes a new pair; otherwise an OpenSSH public key line to import.
  publicKey: z.string().trim(),
})

export type CreateKeyPairValues = z.infer<typeof createKeyPairSchema>
