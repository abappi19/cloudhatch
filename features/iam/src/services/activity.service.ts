import type { Principal } from '@cloudhatch/core/middlewares/guard'
import { recordActivity } from '@cloudhatch/activity-log'

export type Change = { resourceType: string; resourceId: string; action: string; projectId?: string; jobId?: string; message?: string }

/** Writes a change to the activity log (features/activity), with who made it. Never put a secret in `message`. */
export const record = (principal: Principal | null, change: Change) =>
  recordActivity({ ...change, actor: principal?.id ?? 'system', ip: principal?.ip, userAgent: principal?.userAgent })
