// Every service in the console, by category, in the order the services menu shows them. `kind` is the
// console's path; queries/resource.query.ts maps it to the API's route. `cluster` marks the cluster-wide ones.

export const CATEGORIES = ['Compute', 'Storage', 'Networking', 'Databases', 'Analytics', 'Monitoring', 'Identity'] as const
export type Category = (typeof CATEGORIES)[number]

export type Service = { kind: string; name: string; category: Category; summary: string; cluster?: boolean }

export const SERVICES: Service[] = [
  { kind: 'instances', name: 'Instances', category: 'Compute', summary: 'Virtual machines' },
  { kind: 'images', name: 'Images', category: 'Compute', summary: 'Disk images to launch instances from' },
  { kind: 'instance-snapshots', name: 'Instance snapshots', category: 'Compute', summary: "Copies of an instance's disk and settings" },
  { kind: 'key-pairs', name: 'Key pairs', category: 'Compute', summary: 'SSH keys for signing in to instances' },
  { kind: 'stacks', name: 'Stacks', category: 'Compute', summary: 'Resources described in a YAML template, planned and applied together' },
  { kind: 'schedules', name: 'Scheduled jobs', category: 'Compute', summary: 'Call a URL, run a command or send a message on a cron schedule' },
  { kind: 'autoscaling-groups', name: 'Auto-scaling groups', category: 'Compute', summary: 'Groups of instances that grow and shrink with load' },
  { kind: 'volumes', name: 'Volumes', category: 'Storage', summary: 'Block disks for instances' },
  { kind: 'snapshots', name: 'Volume snapshots', category: 'Storage', summary: 'Point-in-time copies of volumes' },
  { kind: 'sites', name: 'Static websites', category: 'Storage', summary: 'Websites served from a bucket, with HTTPS and a cache' },
  { kind: 'buckets', name: 'Buckets', category: 'Storage', summary: 'S3-compatible object storage' },
  { kind: 'vpcs', name: 'VPCs', category: 'Networking', summary: 'Private networks' },
  { kind: 'subnets', name: 'Subnets', category: 'Networking', summary: 'Address ranges inside a VPC' },
  { kind: 'security-groups', name: 'Security groups', category: 'Networking', summary: 'Firewall rules for instances' },
  { kind: 'elastic-ips', name: 'Elastic IPs', category: 'Networking', summary: 'Public addresses you keep' },
  { kind: 'load-balancers', name: 'Load balancers', category: 'Networking', summary: 'Spread traffic across instances' },
  { kind: 'dns-zones', name: 'DNS zones', category: 'Networking', summary: 'Domains and their records' },
  { kind: 'target-groups', name: 'Target groups', category: 'Networking', summary: 'The instances a load balancer sends traffic to' },
  { kind: 'postgres', name: 'Postgres', category: 'Databases', summary: 'Managed PostgreSQL databases' },
  { kind: 'valkey', name: 'Valkey', category: 'Databases', summary: 'Managed in-memory key-value stores' },
  { kind: 'queues', name: 'Queues', category: 'Databases', summary: 'Message queues and topics' },
  { kind: 'analytics-sites', name: 'Web analytics', category: 'Analytics', summary: 'Visitor counts for your sites' },
  { kind: 'alarms', name: 'Alarms', category: 'Monitoring', summary: 'Alerts when a metric crosses a threshold' },
  { kind: 'activity', name: 'Activity', category: 'Monitoring', summary: 'Every change made in the project' },
  { kind: 'cluster', name: 'Cluster status', category: 'Monitoring', summary: 'Nodes, services, jobs and backups', cluster: true },
  { kind: 'users', name: 'Users', category: 'Identity', summary: 'People who can sign in', cluster: true },
  { kind: 'members', name: 'Project members', category: 'Identity', summary: 'Who can use this project, and their role' },
  { kind: 'secrets', name: 'Secrets', category: 'Identity', summary: 'Passwords and keys your apps read' },
  { kind: 'access-keys', name: 'Access keys', category: 'Identity', summary: 'Keys for the API and S3 clients', cluster: true },
]

export const findService = (kind: string) => SERVICES.find((s) => s.kind === kind)

/**
 * The services that are built and pass their own tests, but haven't run yet on a real host with the service
 * they drive (PowerDNS, the edge's HAProxy, VictoriaMetrics). The console marks them Preview. One list.
 */
export const PREVIEW = new Set(['dns-zones', 'load-balancers', 'target-groups', 'sites', 'alarms'])

/** Each category's tile colour in the services menu. */
export const CATEGORY_TONE: Record<Category, string> = {
  Compute: 'bg-[#e8892a]',
  Storage: 'bg-[#3f8f4f]',
  Networking: 'bg-[#7a52c7]',
  Databases: 'bg-[#2f6fd6]',
  Analytics: 'bg-[#1f8f8f]',
  Monitoring: 'bg-[#c2416b]',
  Identity: 'bg-[#bf3a2b]',
}
