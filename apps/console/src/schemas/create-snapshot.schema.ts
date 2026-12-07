import { z } from 'zod'
import { NAME } from '../consts/patterns.const'

// One form for both kinds of snapshot: `sourceId` is the volume or the instance.
export const createSnapshotSchema = z.object({
  sourceId: z.string().min(1, 'Pick what to snapshot.'),
  name: z.string().regex(NAME.pattern, NAME.message),
})

export type CreateSnapshotValues = z.infer<typeof createSnapshotSchema>
