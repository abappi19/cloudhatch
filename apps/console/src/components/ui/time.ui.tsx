import { relativeTime } from '../../utils/time.util'

/** A relative time ("3 hours ago"), with the full date on hover. A missing time (public images have none) shows a dash. */
export function Time({ iso }: { iso: string | Date | null | undefined }) {
  const at = iso ? new Date(iso) : undefined
  if (!at || Number.isNaN(at.getTime())) return <span>–</span>
  return (
    <time dateTime={at.toISOString()} title={at.toLocaleString()} className="whitespace-nowrap">
      {relativeTime(at)}
    </time>
  )
}
