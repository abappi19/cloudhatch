import { relativeTime } from '../../utils/time.util'

/** A relative time ("3 hours ago"), with the full date on hover. */
export function Time({ iso }: { iso: string | Date }) {
  const at = new Date(iso)
  return (
    <time dateTime={at.toISOString()} title={at.toLocaleString()} className="whitespace-nowrap">
      {relativeTime(at)}
    </time>
  )
}
