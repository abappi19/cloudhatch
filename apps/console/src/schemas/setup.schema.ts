import { z } from 'zod'

export const ROLES = ['control', 'compute', 'storage', 'edge'] as const

export const setupSchema = z
  .object({
    token: z.string().trim().min(1, 'Paste the setup token from `cloudhatch setup-token`.'),
    username: z
      .string()
      .trim()
      .regex(/^[a-z][a-z0-9_-]{1,31}$/, 'Use 2 to 32 lowercase letters, digits, - or _, starting with a letter.'),
    password: z.string().min(12, 'Use at least 12 characters.'),
    confirm: z.string(),
    clusterName: z
      .string()
      .trim()
      .regex(/^[a-z0-9][a-z0-9-]{0,62}$/, 'Use lowercase letters, digits and -, up to 63 characters.'),
    roles: z.array(z.enum(ROLES)).min(1, 'Pick at least one role.'),
  })
  .refine((v) => v.password === v.confirm, { path: ['confirm'], message: "The passwords don't match." })
  .refine((v) => v.roles.includes('control'), { path: ['roles'], message: 'The first machine has to run the control plane.' })

export type SetupValues = z.infer<typeof setupSchema>
