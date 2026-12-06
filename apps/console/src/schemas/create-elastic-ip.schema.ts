import { z } from 'zod'
import { IPV4 } from '../consts/patterns.const'

export const createElasticIpSchema = z.object({ address: z.string().regex(IPV4.pattern, IPV4.message) })

export type CreateElasticIpValues = z.infer<typeof createElasticIpSchema>
