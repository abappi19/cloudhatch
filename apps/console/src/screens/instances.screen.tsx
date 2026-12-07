import { Link } from 'wouter'
import { InstanceActions } from '../components/instance-actions.component'
import { type Column, ResourceTable } from '../components/resource/resource-table.component'
import { buttonClass } from '../components/ui/button.ui'
import { CopyId } from '../components/ui/copy-id.ui'
import { EmptyState } from '../components/ui/empty-state.ui'
import { Icon } from '../components/ui/icon.ui'
import { StatusBadge } from '../components/ui/status-badge.ui'
import { Time } from '../components/ui/time.ui'
import { useResources } from '../hooks/use-resources'
import type { Instance } from '../types/resource.type'

const columns: Column<Instance>[] = [
  {
    key: 'name',
    label: 'Name',
    render: (i) => (
      <Link href={`/instances/${i.id}`} className="font-medium text-accent hover:underline">
        {i.name}
      </Link>
    ),
  },
  { key: 'id', label: 'ID', render: (i) => <CopyId value={i.id} /> },
  { key: 'state', label: 'State', render: (i) => <StatusBadge status={i.state} /> },
  { key: 'instanceType', label: 'Type' },
  { key: 'imageId', label: 'Image' },
  { key: 'kind', label: 'Kind', render: (i) => (i.kind === 'vm' ? 'VM' : 'Container'), hidden: true },
  { key: 'keyPairId', label: 'Key pair', render: (i) => <span className="font-mono text-xs">{i.keyPairId ?? '–'}</span>, hidden: true },
  { key: 'nodeId', label: 'Node', render: (i) => <span className="font-mono text-xs">{i.nodeId ?? '–'}</span>, hidden: true },
  { key: 'createdAt', label: 'Launched', render: (i) => <Time iso={i.createdAt} /> },
]

const launch = (
  <Link href="/instances/new" className={buttonClass({ variant: 'primary' })}>
    <Icon name="plus" />
    Launch instance
  </Link>
)

export function InstancesScreen() {
  const { data, error, isPending, refetch } = useResources<Instance>('instances')
  return (
    <ResourceTable
      title="Instances"
      rows={data}
      columns={columns}
      loading={isPending}
      error={error}
      onRefresh={refetch}
      actions={(chosen, clear) => <InstanceActions instances={chosen} onDone={clear} />}
      create={launch}
      empty={
        <EmptyState title="No instances in this project" action={launch}>
          An instance is a virtual machine. Pick an image and a size to launch one.
        </EmptyState>
      }
    />
  )
}
