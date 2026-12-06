import { db } from '@cloudhatch/db'
import { activity } from '@cloudhatch/db/schema/activity.schema'
import type { Principal } from '@cloudhatch/core/middlewares/guard'

export type Change = { resourceType: string; resourceId: string; action: string; projectId?: string; message?: string }

/** Writes a change to the activity log, with who made it. Never put a secret in `message`. */
export const record = (principal: Principal | null, change: Change) => db.insert(activity).values({ ...change, actor: principal?.id ?? 'system' })
