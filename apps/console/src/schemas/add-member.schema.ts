import { z } from 'zod'

export const addMemberSchema = z.object({
  user: z.string().min(1, 'Pick a user.'),
  role: z.enum(['viewer', 'editor', 'admin']),
})

export type AddMemberValues = z.infer<typeof addMemberSchema>
