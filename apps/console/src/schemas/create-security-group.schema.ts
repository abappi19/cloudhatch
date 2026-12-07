import { z } from 'zod'
import { CIDR, NAME } from '../consts/patterns.const'

export const PROTOCOLS = ['tcp', 'udp', 'icmp', 'all'] as const

const rule = z.object({
  protocol: z.enum(PROTOCOLS),
  ports: z.string().regex(/^(\d{1,5}(-\d{1,5})?)?$/, 'A port such as 443, a range such as 8000-8100, or empty for all.'),
  cidrBlock: z.string().regex(CIDR.pattern, CIDR.message),
  description: z.string(),
})

export const createSecurityGroupSchema = z.object({
  vpcId: z.string().min(1, 'Pick a VPC.'),
  name: z.string().regex(NAME.pattern, NAME.message),
  description: z.string(),
  ingress: z.array(rule),
})

export type SecurityGroupRule = z.infer<typeof rule>
export type CreateSecurityGroupValues = z.infer<typeof createSecurityGroupSchema>
