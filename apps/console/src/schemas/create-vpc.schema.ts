import { z } from 'zod'
import { CIDR, NAME } from '../consts/patterns.const'

export const createVpcSchema = z.object({
  name: z.string().regex(NAME.pattern, NAME.message),
  cidrBlock: z.string().regex(CIDR.pattern, CIDR.message),
})

export type CreateVpcValues = z.infer<typeof createVpcSchema>

/** The VPC dialog inside another form: the VPC, and optionally its first subnet, as AWS's "VPC and more" does. */
export const createVpcWithSubnetSchema = createVpcSchema
  .extend({ subnet: z.boolean(), subnetCidr: z.string(), nat: z.boolean() })
  .refine((v) => !v.subnet || CIDR.pattern.test(v.subnetCidr), { path: ['subnetCidr'], message: CIDR.message })

export type CreateVpcWithSubnetValues = z.infer<typeof createVpcWithSubnetSchema>
