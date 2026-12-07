import { Link } from 'wouter'
import type { Column } from '../components/resource/resource-table.component'
import { CopyId } from '../components/ui/copy-id.ui'
import { StatusBadge } from '../components/ui/status-badge.ui'
import { Time } from '../components/ui/time.ui'
import type { Resource } from '../types/resource.type'
import { formatField } from '../utils/format.util'
import { statusOf } from '../utils/status.util'

// Each service's own fields after name, ID and status: [field, label]. The shared list and detail
// screens show these; a field not listed still shows on the detail page.
export const FIELDS: Record<string, [string, string][]> = {
  images: [
    ['os', 'OS'],
    ['public', 'Public'],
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
    ['sizeGib', 'Size'],
    ['instanceId', 'Attached to'],
    ['pool', 'Pool'],
  ],
  'instance-snapshots': [['instanceId', 'Instance']],
  'dns-zones': [],
  stacks: [
    ['statusReason', 'Reason'],
    ['updatedAt', 'Last applied'],
  ],
  sites: [
    ['bucketId', 'Bucket'],
    ['certificateExpiresAt', 'Certificate expires'],
  ],
  schedules: [
    ['expression', 'When'],
    ['timeZone', 'Time zone'],
    ['enabled', 'On'],
    ['nextRunAt', 'Next run'],
  ],
  registries: [
    ['hostname', 'Address'],
    ['size', 'Size'],
  ],
  secrets: [
    ['description', 'Description'],
    ['latestVersion', 'Version'],
  ],
  snapshots: [
    ['volumeId', 'Volume'],
    ['sizeGib', 'Size'],
  ],
  buckets: [
    ['public', 'Public read'],
    ['expireDays', 'Objects expire after (days)'],
  ],
  vpcs: [
    ['cidrBlock', 'CIDR'],
    ['mode', 'Mode'],
  ],
  subnets: [
    ['cidrBlock', 'CIDR'],
    ['vpcId', 'VPC'],
    ['nat', 'NAT'],
  ],
  'security-groups': [
    ['vpcId', 'VPC'],
    ['description', 'Description'],
  ],
  'elastic-ips': [
    ['address', 'Address'],
    ['privateAddress', 'Private address'],
  ],
  'load-balancers': [
    ['type', 'Type'],
    ['address', 'Address'],
  ],
  'target-groups': [
    ['protocol', 'Protocol'],
    ['port', 'Port'],
  ],
  postgres: [
    ['version', 'Version'],
    ['size', 'Size'],
    ['storageGb', 'Storage'],
  ],
  valkey: [
    ['version', 'Version'],
    ['size', 'Size'],
  ],
  queues: [
    ['version', 'Version'],
    ['size', 'Size'],
  ],
  'analytics-sites': [['domain', 'Domain']],
  alarms: [
    ['metric', 'Metric'],
    ['comparison', 'Is'],
    ['threshold', 'Threshold'],
  ],
  users: [
    ['admin', 'Cluster admin'],
    ['totpEnabled', 'Two-factor'],
  ],
  'access-keys': [
    ['user', 'User'],
    ['lastUsed', 'Last used'],
  ],
}

// The kinds whose rows have no status.
const NO_STATUS = new Set(['key-pairs', 'users', 'access-keys', 'secrets', 'schedules'])

/** Name (a link to the resource), ID, status, the service's own fields, then when it was created. */
export function columnsFor<T extends Resource>(kind: string): Column<T>[] {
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
    ...(!NO_STATUS.has(kind)
      ? [{ key: 'status', label: 'Status', value: (r: T) => statusOf(r), render: (r: T) => <StatusBadge status={statusOf(r) ?? 'unknown'} /> }]
      : []),
    ...(FIELDS[kind] ?? []).map(([key, label]): Column<T> => ({ key, label, render: (r) => formatField(key, r[key]) })),
    { key: 'createdAt', label: 'Created', render: (r) => <Time iso={r.createdAt} /> },
  ]
}
