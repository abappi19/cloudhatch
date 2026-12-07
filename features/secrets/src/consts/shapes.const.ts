import { t } from 'elysia'

export const Secret = t.Object({
  id: t.String(),
  projectId: t.String(),
  name: t.String(),
  description: t.Nullable(t.String()),
  latestVersion: t.Integer(),
  createdAt: t.Date(),
})

/** A value: text up to 64 KiB. */
export const Value = t.String({ minLength: 1, maxLength: 65_536 })

export const detail = (summary: string) => ({ tags: ['Secrets'], summary })
