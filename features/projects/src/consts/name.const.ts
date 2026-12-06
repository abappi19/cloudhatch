import { t } from 'elysia'

/** An org or project name. */
export const Name = t.String({ pattern: '^[a-z0-9][a-z0-9-]{0,62}$', description: 'Lower-case letters, digits and dashes' })
