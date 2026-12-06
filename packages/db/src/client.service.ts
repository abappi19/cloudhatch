import { Database } from 'bun:sqlite'
import { mkdirSync } from 'node:fs'
import { dirname } from 'node:path'
import { drizzle } from 'drizzle-orm/bun-sqlite'
import { DB_PATH } from './consts/path.const'

// One connection for the process, opened when this loads, on DB_PATH (consts/path.const.ts).
// WAL lets the console's reads run while a job writes; busy_timeout waits out another process's write.
const path = DB_PATH
if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true })
const sqlite = new Database(path, { create: true, strict: true })
sqlite.run('PRAGMA journal_mode = WAL')
sqlite.run('PRAGMA busy_timeout = 5000')
sqlite.run('PRAGMA foreign_keys = ON')

export const db = drizzle({ client: sqlite })
export type Db = typeof db
