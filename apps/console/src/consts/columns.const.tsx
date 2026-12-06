import { Link } from 'wouter'
import type { Column } from '../components/resource/resource-table.component'
import { CopyId } from '../components/ui/copy-id.ui'
import { StatusBadge } from '../components/ui/status-badge.ui'
import { Time } from '../components/ui/time.ui'
import type { Resource } from '../types/resource.type'
import { formatField } from '../utils/format.util'

// Each service's own fields after name, ID and status: [field, label]. The shared list and detail
// screens show these; a field not listed still shows on the detail page.
export const FIELDS: Record<string, [string, string][]> = {
  images: [
    ['os', 'OS'],
    ['arch', 'Architecture'],
    ['sizeGb', 'Size'],
    ['visibility', 'Visibility'],
  ],
  'key-pairs': [
    ['type', 'Type'],
    ['fingerprint', 'Fingerprint'],
  ],
  'autoscaling-groups': [
    ['min', 'Minimum'],
    ['desired', 'Desired'],
    ['max', 'Maximum'],
    ['current', 'Running'],
  ],
  volumes: [
    ['sizeGb', 'Size'],
    ['attachedTo', 'Attached to'],
    ['pool', 'Pool'],
  ],
  snapshots: [
    ['source', 'Volume'],
    ['sizeGb', 'Size'],
  ],
  buckets: [
    ['objects', 'Objects'],
    ['sizeBytes', 'Size'],
    ['versioning', 'Versioning'],
    ['access', 'Access'],
  ],
  vpcs: [
    ['cidr', 'CIDR'],
    ['subnets', 'Subnets'],
  ],
  subnets: [
    ['cidr', 'CIDR'],
    ['vpc', 'VPC'],
    ['freeIps', 'Free addresses'],
  ],
  'security-groups': [
    ['vpc', 'VPC'],
    ['inboundRules', 'Inbound rules'],
    ['outboundRules', 'Outbound rules'],
    ['description', 'Description'],
  ],
  'elastic-ips': [
    ['address', 'Address'],
    ['instance', 'Instance'],
  ],
  'load-balancers': [
    ['kind', 'Type'],
    ['address', 'Address'],
    ['targets', 'Targets'],
  ],
  postgres: [
    ['version', 'Version'],
    ['sizeGb', 'Storage'],
    ['endpoint', 'Endpoint'],
  ],
  valkey: [
    ['version', 'Version'],
    ['memoryMb', 'Memory'],
    ['endpoint', 'Endpoint'],
  ],
  queues: [
    ['messages', 'Messages'],
    ['inFlight', 'In flight'],
  ],
  'analytics-sites': [
    ['visitors24h', 'Visitors, 24 hours'],
    ['pageviews24h', 'Page views, 24 hours'],
  ],
  alarms: [
    ['metric', 'Metric'],
    ['threshold', 'Threshold'],
  ],
  users: [
    ['admin', 'Cluster admin'],
    ['totp', 'Two-factor'],
  ],
  roles: [['permissions', 'Permissions']],
  'access-keys': [
    ['user', 'User'],
    ['lastUsed', 'Last used'],
  ],
}

/** Name (a link to the resource), ID, status, the service's own fields, then when it was created. */
export function columnsFor<T extends Resource>(kind: string, rows: T[] | undefined): Column<T>[] {
  const hasStatus = rows?.some((r) => typeof r.status === 'string')
  return [
    {
      key: 'name',
      label: 'Name',
      render: (r) => (
        <Link href={`/${kind}/${r.id}`} className="font-medium text-accent hover:underline">
          {r.name}
        </Link>
      ),
    },
    { key: 'id', label: 'ID', render: (r) => <CopyId value={r.id} /> },
    ...(hasStatus ? [{ key: 'status', label: 'Status', render: (r: T) => (r.status ? <StatusBadge status={r.status} /> : '–') }] : []),
    ...(FIELDS[kind] ?? []).map(([key, label]): Column<T> => ({ key, label, render: (r) => formatField(key, r[key]) })),
    { key: 'createdAt', label: 'Created', render: (r) => <Time iso={r.createdAt} /> },
  ]
}
