import { Link, useLocation } from 'wouter'
import { ActivityTable } from '../components/activity-table.component'
import { AddressChanges, StorageChanges, TypeChanges } from '../components/instance-changes.component'
import { ConnectInstance } from '../components/connect-instance.component'
import { InstanceActions } from '../components/instance-actions.component'
import { MonitoringTab } from '../components/monitoring-tab.component'
import { DetailPage } from '../components/resource/detail-page.component'
import { buttonClass } from '../components/ui/button.ui'
import { CopyId } from '../components/ui/copy-id.ui'
import { KeyValues, Panel } from '../components/ui/panel.ui'
import { StatusBadge } from '../components/ui/status-badge.ui'
import { Time } from '../components/ui/time.ui'
import { useInstanceTypes } from '../hooks/use-instances'
import { useUserData } from '../hooks/use-user-data'
import { useResource, useResources } from '../hooks/use-resources'
import type { Instance } from '../types/resource.type'

const link = (kind: string, id: string | null) =>
  id ? (
    <Link href={`/${kind}/${id}`} className="font-mono text-xs text-accent hover:underline">
      {id}
    </Link>
  ) : (
    'None'
  )

export function InstanceScreen({ id }: { id: string }) {
  const { data: i, error, isPending } = useResource<Instance>('instances', id)
  const volumes = useResources('volumes')
  // Polls while an elastic IP is on its way, so the public IP shows as soon as it forwards.
  const eips = useResources('elastic-ips')
  const types = useInstanceTypes()
  const userData = useUserData(id)
  const [, navigate] = useLocation()
  if (isPending) return <p className="text-muted">Loading…</p>
  if (!i) return <p className="text-danger">{error?.message}</p>
  const type = types.data?.find((t) => t.name === i.instanceType)
  const attached = volumes.data?.filter((v) => v.instanceId === i.id) ?? []
  const rootDiskGb = i.rootDiskGb ?? type?.diskGb ?? 0
  return (
    <DetailPage
      name={i.name}
      id={i.id}
      status={i.state}
      actions={
        <>
          <Link href={`/instances/${i.id}?tab=connect`} className={buttonClass()}>
            Connect
          </Link>
          <InstanceActions instances={[i]} onTerminated={() => navigate('/instances')} />
        </>
      }
      tabs={{
        Details: () => (
          <div className="grid gap-4">
            <Panel title="Details">
              <KeyValues
                items={[
                  ['State', <StatusBadge key="s" status={i.state} />],
                  ['Instance type', type ? `${type.name}: ${type.cpus} vCPU, ${type.memoryMb / 1024} GB memory` : i.instanceType],
                  ['Image', i.imageId],
                  ['Kind', i.kind === 'vm' ? 'Virtual machine' : 'Container'],
                  ['Key pair', link('key-pairs', i.keyPairId)],
                  [
                    'Node',
                    i.nodeId ? (
                      <span key="n" className="font-mono text-xs">
                        {i.nodeId}
                      </span>
                    ) : (
                      'Not placed yet'
                    ),
                  ],
                  ['Launched', <Time key="t" iso={i.createdAt} />],
                ]}
              />
              <TypeChanges instance={i} />
            </Panel>
            {/* Editors only: the API answers 403 to anyone else, and the panel stays out. */}
            {userData.data && (
              <Panel title="User data">
                {userData.data.userData ? (
                  <pre className="overflow-x-auto p-4 font-mono text-xs">{userData.data.userData}</pre>
                ) : (
                  <p className="p-4 text-muted">None.</p>
                )}
              </Panel>
            )}
          </div>
        ),
        Networking: () => (
          <Panel title="Networking">
            <KeyValues
              items={[
                ['Subnet', link('subnets', i.subnetId)],
                ['Private IP', i.privateIp ?? '–'],
                ['Public IP', i.publicIp ?? String(eips.data?.find((e) => e.instanceId === i.id && e.status === 'associated')?.address ?? '–')],
                ['Security groups', i.securityGroupIds.length ? i.securityGroupIds.join(', ') : 'None'],
              ]}
            />
            <AddressChanges instance={i} />
          </Panel>
        ),
        Storage: () => (
          <Panel title="Storage">
            <KeyValues items={[['Root disk', `${rootDiskGb} GB`]]} />
            <StorageChanges instance={i} rootDiskGb={rootDiskGb} />
            <table className="w-full border-t border-line">
              <thead>
                <tr className="text-left text-xs text-muted">
                  <th className="px-4 py-2 font-medium">Attached volume</th>
                  <th className="px-4 py-2 font-medium">ID</th>
                  <th className="px-4 py-2 font-medium">Size</th>
                </tr>
              </thead>
              <tbody>
                {attached.map((v) => (
                  <tr key={v.id} className="border-t border-line">
                    <td className="px-4 py-2">
                      <Link href={`/volumes/${v.id}`} className="text-accent hover:underline">
                        {v.name}
                      </Link>
                    </td>
                    <td className="px-4 py-2">
                      <CopyId value={v.id} />
                    </td>
                    <td className="px-4 py-2">{String(v.sizeGib)} GiB</td>
                  </tr>
                ))}
                {!attached.length && (
                  <tr className="border-t border-line">
                    <td colSpan={3} className={volumes.error ? 'px-4 py-4 text-center text-danger' : 'px-4 py-4 text-center text-muted'}>
                      {volumes.error ? (
                        volumes.error.message
                      ) : (
                        <>
                          No volumes attached. Attach one from{' '}
                          <Link href="/volumes" className="text-accent hover:underline">
                            Volumes
                          </Link>
                          .
                        </>
                      )}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </Panel>
        ),
        Connect: () => <ConnectInstance instance={i} />,
        Monitoring: () => <MonitoringTab id={i.id} />,
        Activity: () => <ActivityTable resourceId={i.id} title={`Activity of ${i.name}`} />,
      }}
    />
  )
}
