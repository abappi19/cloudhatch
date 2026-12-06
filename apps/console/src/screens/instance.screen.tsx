import { Link, useLocation } from 'wouter'
import { ActivityTable } from '../components/activity-table.component'
import { InstanceActions } from '../components/instance-actions.component'
import { MonitoringTab } from '../components/monitoring-tab.component'
import { DetailPage } from '../components/resource/detail-page.component'
import { CopyId } from '../components/ui/copy-id.ui'
import { KeyValues, Panel } from '../components/ui/panel.ui'
import { StatusBadge } from '../components/ui/status-badge.ui'
import { Time } from '../components/ui/time.ui'
import { useResource } from '../hooks/use-resources'
import type { Instance } from '../types/resource.type'

const mono = (text: string | null) => (text ? <span className="font-mono text-xs">{text}</span> : '–')

export function InstanceScreen({ id }: { id: string }) {
  const { data: i, error, isPending } = useResource<Instance>('instances', id)
  const [, navigate] = useLocation()
  if (isPending) return <p className="text-muted">Loading…</p>
  if (error) return <p className="text-danger">{error.message}</p>
  return (
    <DetailPage
      name={i.name}
      id={i.id}
      status={i.status}
      actions={<InstanceActions instances={[i]} onTerminated={() => navigate('/instances')} />}
      tabs={{
        Details: () => (
          <Panel title="Details">
            <KeyValues
              items={[
                ['Status', <StatusBadge key="s" status={i.status} />],
                ['Instance type', i.type],
                ['Image', i.image],
                ['Key pair', i.keyPair ?? 'None'],
                ['Node', i.node ?? 'Not placed yet'],
                ['Launched', <Time key="t" iso={i.createdAt} />],
              ]}
            />
          </Panel>
        ),
        Networking: () => (
          <Panel title="Networking">
            <KeyValues
              items={[
                ['Private IP', mono(i.privateIp)],
                ['Public IP', mono(i.publicIp)],
                [
                  'VPC',
                  <Link key="v" href={`/vpcs/${i.vpc}`} className="text-accent hover:underline">
                    {i.vpc}
                  </Link>,
                ],
                [
                  'Subnet',
                  <Link key="s" href={`/subnets/${i.subnet}`} className="text-accent hover:underline">
                    {i.subnet}
                  </Link>,
                ],
                ['Security groups', i.securityGroups.join(', ')],
              ]}
            />
          </Panel>
        ),
        Storage: () => (
          <Panel title="Storage">
            <KeyValues items={[['Root disk', `${i.diskGb} GB`]]} />
            {i.volumes.length > 0 && (
              <table className="w-full border-t border-line">
                <thead>
                  <tr className="text-left text-xs text-muted">
                    <th className="px-4 py-2 font-medium">Volume</th>
                    <th className="px-4 py-2 font-medium">Device</th>
                    <th className="px-4 py-2 font-medium">Size</th>
                  </tr>
                </thead>
                <tbody>
                  {i.volumes.map((v) => (
                    <tr key={v.id} className="border-t border-line">
                      <td className="px-4 py-2">
                        {v.name} <CopyId value={v.id} />
                      </td>
                      <td className="px-4 py-2 font-mono text-xs">{v.device}</td>
                      <td className="px-4 py-2">{v.sizeGb} GB</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            )}
          </Panel>
        ),
        Monitoring: () => <MonitoringTab kind="instances" id={i.id} />,
        Activity: () => <ActivityTable resourceId={i.id} title={`Activity of ${i.name}`} />,
      }}
    />
  )
}
