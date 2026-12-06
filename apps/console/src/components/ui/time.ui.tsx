import { relativeTime } from '../../utils/time.util'

/** A relative time ("3 hours ago"), with the full date on hover. */
export function Time({ iso }: { iso: string }) {
  return (
    <time dateTime={iso} title={new Date(iso).toLocaleString()} className="whitespace-nowrap">
      {relativeTime(iso)}
    </time>
  )
}
