import { z } from 'zod'
import { IPV4 } from '../consts/patterns.const'

export const createLoadBalancerSchema = z.object({
  name: z.string().regex(/^[a-z][a-z0-9-]{0,62}$/, 'Use lowercase letters, digits and -, starting with a letter.'),
  type: z.enum(['network', 'application']),
  subnetId: z.string().min(1, 'Pick a subnet.'),
  address: z.string().regex(IPV4.pattern, IPV4.message),
  protocol: z.enum(['tcp', 'http', 'https']),
  port: z.number({ error: 'Enter a port.' }).int().min(1).max(65535),
  targetGroupId: z.string().min(1, 'Pick a target group.'),
  certificate: z.string(),
})

export type CreateLoadBalancerValues = z.infer<typeof createLoadBalancerSchema>
