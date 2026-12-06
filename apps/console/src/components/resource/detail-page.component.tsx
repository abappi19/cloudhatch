import type { ReactNode } from 'react'
import { useSearchParams } from 'wouter'
import { CopyId } from '../ui/copy-id.ui'
import { StatusBadge } from '../ui/status-badge.ui'
import { Tabs } from '../ui/tabs.ui'

/**
 * One resource's page: its name, ID and status, the actions, and tabs. The open tab is in the URL
 * (`?tab=`), so a link can point at it. The first tab is the default.
 */
export function DetailPage({
  name,
  id,
  status,
  actions,
  tabs,
}: {
  name: string
  id: string
  status?: string
  actions?: ReactNode
  tabs: Record<string, () => ReactNode>
}) {
  const [params, setParams] = useSearchParams()
  const names = Object.keys(tabs)
  const tab = names.find((t) => t.toLowerCase() === params.get('tab')) ?? names[0]!
  return (
    <div className="grid gap-4">
      <header className="flex flex-wrap items-start gap-3">
        <div className="mr-auto grid gap-1">
          <h1 className="text-xl font-semibold">{name}</h1>
          <div className="flex flex-wrap items-center gap-3 text-muted">
            <CopyId value={id} />
            {status && <StatusBadge status={status} />}
          </div>
        </div>
        {actions && <div className="flex flex-wrap gap-2">{actions}</div>}
      </header>
      <Tabs tabs={names} value={tab} onChange={(t) => setParams({ tab: t.toLowerCase() }, { replace: true })} />
      <div>{tabs[tab]!()}</div>
    </div>
  )
}
