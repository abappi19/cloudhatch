import { cn } from '../../utils/cn.util'
import { isMoving } from '../../utils/status.util'

// Which colour each status word gets. Anything on its way somewhere (-ing) is a warning colour with a pulse.
const OK = ['running', 'available', 'active', 'in-use', 'completed', 'associated', 'ok', 'done', 'OK']
const BAD = ['error', 'failed', 'alarm', 'terminated', 'ALARM', 'offline', 'degraded']

/** A resource's status as a dot and its word. */
export function StatusBadge({ status }: { status: string }) {
  const tone = OK.includes(status) ? 'bg-ok' : BAD.includes(status) ? 'bg-danger' : isMoving(status) ? 'bg-warn animate-pulse' : 'bg-line-strong'
  return (
    <span className="inline-flex items-center gap-1.5 whitespace-nowrap">
      <span className={cn('size-2 rounded-full', tone)} aria-hidden />
      {status.replace(/-/g, ' ')}
    </span>
  )
}
