import { z } from 'zod'
import { NAME } from '../consts/patterns.const'

export const stackSchema = z.object({
  name: z.string().regex(NAME.pattern, NAME.message),
  template: z.string().refine((t) => t.trim().length > 0, 'Write the template, or paste one.'),
})

export type StackValues = z.infer<typeof stackSchema>
