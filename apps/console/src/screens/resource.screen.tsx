import { useState } from 'react'
import { useLocation } from 'wouter'
import { ActivityTable } from '../components/activity-table.component'
import { BucketAccess } from '../components/bucket-access.component'
import { BucketObjects } from '../components/bucket-objects.component'
import { ConnectService } from '../components/connect-service.component'
import { DeleteDialog } from '../components/resource/delete-dialog.component'
import { DetailPage } from '../components/resource/detail-page.component'
import { RestoreButton } from '../components/restore-button.component'
import { SecurityGroupRules } from '../components/security-group-rules.component'
import { DnsRecords } from '../components/dns-records.component'
import { RegistryUsage } from '../components/registry-usage.component'
import { ScheduleRuns } from '../components/schedule-runs.component'
import { StackDrift, StackOutputs, StackResources, StackTemplate } from '../components/stack-tabs.component'
import { SiteCache, SiteHostname } from '../components/site-panels.component'
import { SecretVersions } from '../components/secret-versions.component'
import { Button } from '../components/ui/button.ui'
import { KeyValues, Panel } from '../components/ui/panel.ui'
import { FIELDS } from '../consts/columns.const'
import { findService } from '../consts/services.const'
import { useDeleteResources, useResource } from '../hooks/use-resources'
import { toast } from '../stores/toast.store'
import { canDelete } from '../services/resource.service'
import { formatField } from '../utils/format.util'
import { statusOf } from '../utils/status.util'
import { NotFoundScreen } from './not-found.screen'

// The managed services a client connects to by address and port.
const MANAGED_CONNECT = new Set(['postgres', 'valkey', 'queues'])

const SHOWN_ELSEWHERE = new Set(['id', 'name', 'status', 'state', 'projectId'])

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
  if (!data) return <p className="text-danger">{error?.message}</p>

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
        status={statusOf(data)}
        actions={
          <>
            {(kind === 'snapshots' || kind === 'instance-snapshots') && <RestoreButton kind={kind} id={data.id} name={data.name} />}
            {canDelete(kind) && (
              <Button variant="danger" onClick={() => setDeleting(true)}>
                Delete
              </Button>
            )}
          </>
        }
        tabs={{
          Details: () => (
            <Panel title="Details">
              <KeyValues items={fields} />
            </Panel>
          ),
          ...(kind === 'buckets' && { Objects: () => <BucketObjects bucket={data} />, Access: () => <BucketAccess bucket={data} /> }),
          ...(kind === 'dns-zones' && { Records: () => <DnsRecords zone={data.id} domain={data.name} /> }),
          ...(kind === 'security-groups' && { Rules: () => <SecurityGroupRules group={data} /> }),
          ...(kind === 'stacks' && {
            Resources: () => <StackResources name={data.name} />,
            Outputs: () => <StackOutputs name={data.name} />,
            Template: () => <StackTemplate name={data.name} />,
            Drift: () => <StackDrift name={data.name} />,
          }),
          ...(kind === 'sites' && { Hostname: () => <SiteHostname site={data} />, Settings: () => <SiteCache site={data} /> }),
          ...(MANAGED_CONNECT.has(kind) && { Connect: () => <ConnectService service={data} kind={kind} /> }),
          ...(kind === 'registries' && { 'Push and pull': () => <RegistryUsage registry={data} /> }),
          ...(kind === 'schedules' && { Runs: () => <ScheduleRuns schedule={data} /> }),
          ...(kind === 'secrets' && { Value: () => <SecretVersions id={data.id} /> }),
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
          remove.mutate([data], {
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
