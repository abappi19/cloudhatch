import { z } from 'zod'

export const signInSchema = z.object({
  username: z.string().trim().min(1, 'Enter your username.'),
  password: z.string().min(1, 'Enter your password.'),
  totp: z
    .string()
    .regex(/^\d{6}$/, 'Enter the 6-digit code.')
    .optional(),
})

export type SignInValues = z.infer<typeof signInSchema>
