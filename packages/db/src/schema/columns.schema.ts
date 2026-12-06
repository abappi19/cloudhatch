import { integer, text } from 'drizzle-orm/sqlite-core'

/** A random ID with the resource's prefix and 17 hex characters, as the clouds' IDs look: `i-0f3a…`, `prj-…`. */
export const newId = (prefix: string) => `${prefix}-${crypto.randomUUID().replaceAll('-', '').slice(0, 17)}`

/** The primary key of a table whose rows get `newId(prefix)`. */
export const id = (prefix: string) =>
  text('id')
    .primaryKey()
    .$defaultFn(() => newId(prefix))

/** A time stored as Unix milliseconds. */
export const time = (name: string) => integer(name, { mode: 'timestamp_ms' })

/** When the row was made. */
export const createdAt = () =>
  time('created_at')
    .notNull()
    .$defaultFn(() => new Date())
