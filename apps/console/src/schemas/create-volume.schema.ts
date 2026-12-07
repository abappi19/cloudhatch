import { z } from 'zod'
import { NAME } from '../consts/patterns.const'

export const createVolumeSchema = z.object({
  name: z.string().regex(NAME.pattern, NAME.message),
  sizeGib: z.number({ error: 'Enter a size in GiB.' }).int().min(1).max(65536),
  format: z.enum(['block', 'filesystem']),
  // Made on this instance's node, so it can attach there.
  instanceId: z.string(),
})

export type CreateVolumeValues = z.infer<typeof createVolumeSchema>
