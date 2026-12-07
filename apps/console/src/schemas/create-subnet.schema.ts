import { z } from 'zod'
import { CIDR, NAME } from '../consts/patterns.const'

export const createSubnetSchema = z.object({
  vpcId: z.string().min(1, 'Pick a VPC.'),
  name: z.string().regex(NAME.pattern, NAME.message),
  cidrBlock: z.string().regex(CIDR.pattern, CIDR.message),
  nat: z.boolean(),
})

export type CreateSubnetValues = z.infer<typeof createSubnetSchema>
