import { PREVIEW } from '../../consts/services.const'

/** "Preview" beside a service that hasn't run on a real host yet (consts/services.const.ts PREVIEW); nothing otherwise. */
export function PreviewBadge({ kind }: { kind: string }) {
  if (!PREVIEW.has(kind)) return null
  return (
    <span title="Not yet tested on a real host" className="ml-1.5 rounded border border-warn px-1 align-middle text-xs font-normal text-warn">
      Preview
    </span>
  )
}
