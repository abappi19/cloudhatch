import { z } from 'zod'
import { NAME } from '../consts/patterns.const'

export const createTargetGroupSchema = z.object({
  vpcId: z.string().min(1, 'Pick a VPC.'),
  name: z.string().regex(NAME.pattern, NAME.message),
  protocol: z.enum(['tcp', 'http']),
  port: z.number({ error: 'Enter a port.' }).int().min(1).max(65535),
  healthPath: z.string().regex(/^(\/[A-Za-z0-9._~!$&'()*+,;=:@%/-]*)?$/, 'A path starting with /, or empty.'),
})

export type CreateTargetGroupValues = z.infer<typeof createTargetGroupSchema>
