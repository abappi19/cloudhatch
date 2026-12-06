import { t } from 'elysia'
import { volumeFormats } from '../db/volumes.schema'

const Limit = t.String({
  pattern: '^[1-9][0-9]*(iops|kB|MB|GB|KiB|MiB|GiB)$',
  description: 'A cap on IOPS (500iops) or bytes per second (100MB)',
})

/** The volume settings a create or an update takes. A null limit removes it. */
export const VolumeSettings = {
  sizeGib: t.Integer({ minimum: 1, maximum: 65536, description: 'The size in GiB' }),
  readLimit: t.Optional(t.Nullable(Limit)),
  writeLimit: t.Optional(t.Nullable(Limit)),
}
