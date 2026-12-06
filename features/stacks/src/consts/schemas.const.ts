import { t } from 'elysia'

export const StackBody = t.Object({
  template: t.String({ maxLength: 1_000_000, description: 'The stack template, in YAML or JSON' }),
  parameters: t.Optional(t.Record(t.String(), t.Union([t.String(), t.Number(), t.Boolean()]))),
})

export const StackParams = t.Object({ project: t.String(), stack: t.String({ pattern: '^[a-z][a-z0-9-]{0,62}$' }) })
