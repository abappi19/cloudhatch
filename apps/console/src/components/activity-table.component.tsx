import { useActivity } from '../hooks/use-resources'
import type { Activity } from '../types/resource.type'
import { type Column, ResourceTable } from './resource/resource-table.component'
import { EmptyState } from './ui/empty-state.ui'
import { StatusBadge } from './ui/status-badge.ui'
import { Time } from './ui/time.ui'

// `instance.create.done` → done, `instance.create.failed` → failed.
const outcome = (action: string) => action.split('.').at(-1) ?? action

type Row = Omit<Activity, 'id'> & { id: string }

const columns: Column<Row>[] = [
  { key: 'createdAt', label: 'When', render: (a) => <Time iso={a.createdAt} /> },
  { key: 'action', label: 'Action', render: (a) => <span className="font-mono text-xs">{a.action}</span> },
  { key: 'outcome', label: 'Result', value: (a) => outcome(a.action), render: (a) => <StatusBadge status={outcome(a.action)} /> },
  { key: 'message', label: 'What happened' },
  { key: 'actor', label: 'By' },
  { key: 'resourceType', label: 'Resource type', hidden: true },
  { key: 'resourceId', label: 'Resource ID', render: (a) => <span className="font-mono text-xs">{a.resourceId}</span>, hidden: true },
]

/** The project's activity, or one resource's, newest first. */
export function ActivityTable({ resourceId, title = 'Activity' }: { resourceId?: string; title?: string }) {
  const { data, error, isPending, refetch } = useActivity(resourceId)
  // The table keys rows by a string ID.
  const rows: Row[] | undefined = data?.items.map((a) => ({ ...a, id: String(a.id) }))
  return (
    <ResourceTable
      title={title}
      rows={rows}
      columns={columns}
      loading={isPending}
      error={error}
      onRefresh={refetch}
      empty={<EmptyState title="No activity yet">Changes to resources show here as they happen.</EmptyState>}
    />
  )
}
