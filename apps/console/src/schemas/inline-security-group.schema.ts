import { z } from 'zod'
import { CIDR, NAME } from '../consts/patterns.const'

// The security group dialog inside another form: a name, and the common inbound rules AWS offers as checkboxes.
export const inlineSecurityGroupSchema = z
  .object({
    name: z.string().regex(NAME.pattern, NAME.message),
    description: z.string(),
    ssh: z.boolean(),
    sshSource: z.string(),
    http: z.boolean(),
    https: z.boolean(),
  })
  .refine((v) => !v.ssh || CIDR.pattern.test(v.sshSource), { path: ['sshSource'], message: CIDR.message })

export type InlineSecurityGroupValues = z.infer<typeof inlineSecurityGroupSchema>
