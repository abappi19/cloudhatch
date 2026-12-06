import { z } from 'zod'
import { CIDR, NAME } from '../consts/patterns.const'

export const createVpcSchema = z.object({
  name: z.string().regex(NAME.pattern, NAME.message),
  cidr: z.string().regex(CIDR.pattern, CIDR.message),
})

export type CreateVpcValues = z.infer<typeof createVpcSchema>
