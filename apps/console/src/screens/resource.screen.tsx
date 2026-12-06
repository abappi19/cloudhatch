import { useState } from 'react'
import { useLocation } from 'wouter'
import { ActivityTable } from '../components/activity-table.component'
import { MonitoringTab } from '../components/monitoring-tab.component'
import { DeleteDialog } from '../components/resource/delete-dialog.component'
import { DetailPage } from '../components/resource/detail-page.component'
import { Button } from '../components/ui/button.ui'
import { KeyValues, Panel } from '../components/ui/panel.ui'
import { FIELDS } from '../consts/columns.const'
import { findService } from '../consts/services.const'
import { useDeleteResources, useResource } from '../hooks/use-resources'
import { toast } from '../stores/toast.store'
import { formatField } from '../utils/format.util'
import { NotFoundScreen } from './not-found.screen'

// The kinds that have metrics, which get a Monitoring tab.
const MONITORED = new Set(['volumes', 'load-balancers', 'postgres', 'valkey', 'queues'])
const SHOWN_ELSEWHERE = new Set(['id', 'name', 'status'])

// `freeIps` → "Free ips", for fields FIELDS doesn't name.
const labelOf = (key: string) => key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())

/** One resource of a service without a screen of its own: every field, and its activity. */
export function ResourceScreen({ kind, id }: { kind: string; id: string }) {
  const service = findService(kind)
  const { data, error, isPending } = useResource(kind, id)
  const remove = useDeleteResources(kind)
  const [deleting, setDeleting] = useState(false)
  const [, navigate] = useLocation()
  if (!service) return <NotFoundScreen />
  if (isPending) return <p className="text-muted">Loading…</p>
  if (error) return <p className="text-danger">{error.message}</p>

  const named = new Map(FIELDS[kind] ?? [])
  const fields = Object.entries(data)
    .filter(([key]) => !SHOWN_ELSEWHERE.has(key))
    .map(([key, value]): [string, string] => [named.get(key) ?? (key === 'createdAt' ? 'Created' : labelOf(key)), formatField(key, value)])
  const noun = service.name.toLowerCase().replace(/s$/, '')
  return (
    <>
      <DetailPage
        name={data.name}
        id={data.id}
        status={typeof data.status === 'string' ? data.status : undefined}
        actions={
          <Button variant="danger" onClick={() => setDeleting(true)}>
            Delete
          </Button>
        }
        tabs={{
          Details: () => (
            <Panel title="Details">
              <KeyValues items={fields} />
            </Panel>
          ),
          ...(MONITORED.has(kind) && { Monitoring: () => <MonitoringTab kind={kind} id={data.id} /> }),
          Activity: () => <ActivityTable resourceId={data.id} title={`Activity of ${data.name}`} />,
        }}
      />
      <DeleteDialog
        open={deleting}
        onClose={() => setDeleting(false)}
        noun={noun}
        names={[data.name]}
        busy={remove.isPending}
        onConfirm={() =>
          remove.mutate([data.id], {
            onSuccess: () => {
              toast(`Deleted ${data.name}.`)
              navigate(`/${kind}`)
            },
            onError: (e) => toast(e.message, 'error'),
          })
        }
      />
    </>
  )
}
