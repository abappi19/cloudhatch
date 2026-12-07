import type { Activity, Instance, Resource } from '../types/resource.type'

// The mock layer's starting data, in the API's shapes: one cluster with two projects and a few of everything.
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
const hex = () => Array.from({ length: 17 }, () => Math.floor(Math.random() * 16).toString(16)).join('')

/** A new ID in the API's form: a type prefix and 17 hex characters. */
export const mockId = (prefix: string) => `${prefix}-${hex()}`

// The same sizes as features/instance-types.
export const instanceTypes = [
  { name: 't2.nano', cpus: 1, memoryMb: 512, diskGb: 10 },
  { name: 't2.micro', cpus: 1, memoryMb: 1024, diskGb: 10 },
  { name: 't2.small', cpus: 1, memoryMb: 2048, diskGb: 20 },
  { name: 't2.medium', cpus: 2, memoryMb: 4096, diskGb: 40 },
  { name: 't2.large', cpus: 2, memoryMb: 8192, diskGb: 80 },
  { name: 't2.xlarge', cpus: 4, memoryMb: 16384, diskGb: 160 },
  { name: 't2.2xlarge', cpus: 8, memoryMb: 32768, diskGb: 320 },
]

export const projects = [
  { id: 'prj-0a1b2c3d4e5f60718', orgId: 'org-0a1b2c3d4e5f60718', name: 'default', createdAt: ago(60 * 24 * 60), deletedAt: null },
  { id: 'prj-1f2e3d4c5b6a79808', orgId: 'org-0a1b2c3d4e5f60718', name: 'staging', createdAt: ago(60 * 24 * 30), deletedAt: null },
]

const r = (prefix: string, name: string, minutes: number, extra: Record<string, unknown> = {}): Resource => ({
  id: mockId(prefix),
  name,
  createdAt: ago(minutes),
  ...extra,
})

/** Every collection under /v1/projects/:project, keyed by kind. Only the first project has rows. */
export function seed(): Record<string, Resource[]> {
  const project = projects[0]!.id
  const laptop = r('key', 'laptop', 60 * 24 * 9, { type: 'ssh-ed25519', fingerprint: 'SHA256:q8vJ2c0V3kq1pX5Yt2yOe7r6wq9Rz1fE4mY0aB3cD5g' })
  const vpc = r('vpc', 'main', 60 * 24 * 60, { cidrBlock: '10.0.0.0/16', mode: 'lite', status: 'available' })
  const subnetA = r('subnet', 'main-a', 60 * 24 * 60, { vpcId: vpc.id, cidrBlock: '10.0.1.0/24', nat: true, status: 'available' })
  const subnetB = r('subnet', 'main-b', 60 * 24 * 60, { vpcId: vpc.id, cidrBlock: '10.0.2.0/24', nat: false, status: 'available' })
  const instance = (name: string, state: Instance['state'], minutes: number, extra: Partial<Instance> = {}): Instance => ({
    ...r('i', name, minutes),
    projectId: project,
    kind: 'vm',
    instanceType: 't2.small',
    imageId: 'debian-12',
    keyPairId: laptop.id,
    userData: '#cloud-config\npackages:\n  - nginx',
    subnetId: subnetA.id,
    nodeId: 'node-5f1c0a7e2b9d84c63',
    securityGroupIds: [],
    rootDiskGb: 20,
    privateIp: '10.0.1.12',
    publicIp: null,
    state,
    ...extra,
  })
  const worker = instance('worker', 'stopped', 60 * 72, { instanceType: 't2.medium' })
  return {
    instances: [
      instance('web-1', 'running', 60 * 26),
      instance('web-2', 'running', 60 * 26),
      worker,
      instance('build-cache', 'running', 45, { instanceType: 't2.large', imageId: 'ubuntu-24.04' }),
    ],
    // Public images have no createdAt, as in the API.
    images: [
      { id: 'debian-12', name: 'Debian 12', os: 'debian', public: true, status: 'available' } as unknown as Resource,
      { id: 'ubuntu-24.04', name: 'Ubuntu 24.04 LTS', os: 'ubuntu', public: true, status: 'available' } as unknown as Resource,
      { id: 'alpine-3.22', name: 'Alpine 3.22', os: 'alpine', public: true, status: 'available' } as unknown as Resource,
      r('ami', 'web-golden', 60 * 5, { os: 'debian', public: false, status: 'available' }),
    ],
    'key-pairs': [laptop, r('key', 'ci', 60 * 24 * 2, { type: 'ssh-ed25519', fingerprint: 'SHA256:Zx7c1Lr0Bq4Nw8Ue2Ka6Hs3Pd9Vf5Tg1Ym2Jo0Ri4Wc' })],
    'autoscaling-groups': [r('asg', 'web', 60 * 24, { status: 'active', min: 2, max: 6, desired: 2, current: 2 })],
    volumes: [
      r('vol', 'db-data', 60 * 24 * 3, { status: 'in-use', sizeGib: 100, instanceId: worker.id, pool: 'default' }),
      r('vol', 'scratch', 60 * 3, { status: 'available', sizeGib: 50, instanceId: null, pool: 'default' }),
    ],
    snapshots: [r('snap', 'db-data-nightly', 60 * 8, { status: 'available', sizeGib: 100, volumeId: 'vol-db-data' })],
    'instance-snapshots': [r('isnap', 'worker-before-upgrade', 60 * 30, { status: 'available', instanceId: worker.id })],
    'dns-zones': [r('zone', 'example.org', 60 * 24 * 20, { status: 'available', nameservers: ['ns1.example.org', 'ns2.example.org'] })],
    secrets: [r('sec', 'db/password', 60 * 24 * 5, { description: 'The app database password', latestVersion: 2 })],
    buckets: [
      r('bkt', 'assets', 60 * 24 * 14, { objects: 1204, sizeBytes: 3_221_225_472, versioning: true, access: 'private' }),
      r('bkt', 'backups', 60 * 24 * 40, { objects: 88, sizeBytes: 64_424_509_440, versioning: false, access: 'private' }),
    ],
    vpcs: [vpc],
    subnets: [subnetA, subnetB],
    'security-groups': [
      r('sg', 'default', 60 * 24 * 60, { vpcId: vpc.id, description: 'Traffic between members, and all outbound', status: 'available' }),
      r('sg', 'web', 60 * 24 * 20, { vpcId: vpc.id, description: 'HTTP, HTTPS and SSH in', status: 'available' }),
    ],
    'elastic-ips': [r('eip', 'web-ip', 60 * 24 * 20, { status: 'associated', address: '203.0.113.11', privateAddress: '10.0.1.11' })],
    'target-groups': [r('tg', 'web', 60 * 24 * 20, { vpcId: vpc.id, protocol: 'http', port: 80, status: 'available' })],
    'load-balancers': [r('lb', 'web-lb', 60 * 24 * 20, { status: 'active', type: 'application', subnetId: subnetA.id, address: '203.0.113.40' })],
    'managed-services': [
      r('db', 'app-db', 60 * 24 * 12, { engine: 'postgresql', version: '17', size: 'small', storageGb: 20, subnetId: subnetA.id, status: 'available' }),
      r('db', 'sessions', 60 * 24 * 12, {
        engine: 'valkey',
        version: '9',
        size: 'small',
        storageGb: 10,
        subnetId: subnetA.id,
        status: 'available',
        endpoint: '10.0.1.20',
        port: 6379,
        username: 'default',
      }),
      r('db', 'images', 60 * 24 * 3, {
        engine: 'zot',
        version: '2',
        size: 'small',
        storageGb: 10,
        subnetId: subnetA.id,
        status: 'available',
        hostname: 'images.registry.example.org',
      }),
      r('db', 'events', 60 * 24 * 7, { engine: 'nats', version: '2', size: 'small', storageGb: 10, subnetId: subnetA.id, status: 'available' }),
    ],
    schedules: [
      r('sched', 'nightly-report', 60 * 24 * 4, {
        expression: '0 3 * * *',
        timeZone: 'UTC',
        enabled: true,
        nextRunAt: new Date(Date.now() + 5 * 3600_000).toISOString(),
        target: { type: 'https', url: 'https://example.org/cron/report', method: 'POST' },
      }),
    ],
    stacks: [
      r('stk', 'app', 60 * 24, {
        status: 'applied',
        statusReason: null,
        updatedAt: ago(60),
        outputs: { subnetId: 'subnet-0a1b2c' },
        parameters: {},
        template: 'resources:\n  network:\n    type: vpc\n    properties:\n      name: app\n      cidrBlock: 10.20.0.0/16\n',
      }),
    ],
    sites: [
      r('site', 'www.example.org', 60 * 24 * 2, {
        hostname: 'www.example.org',
        bucketId: 'bkt-assets',
        prefix: '',
        indexDocument: 'index.html',
        errorDocument: '404.html',
        spa: false,
        cacheMb: 64,
        cacheTtlSeconds: 300,
        status: 'unverified',
        verifiedAt: null,
        certificateExpiresAt: null,
        verification: { name: '_cloudhatch-verify.www.example.org', value: 'cloudhatch-site-verification=0f3a9c' },
      }),
    ],
    'analytics/sites': [r('site', 'blog', 60 * 24 * 30, { domain: 'example.org', status: 'active' })],
    alarms: [
      r('alarm', 'web cpu high', 60 * 24 * 4, { state: 'OK', metric: 'cpu', comparison: '>', threshold: 80 }),
      r('alarm', 'disk almost full', 60 * 24 * 4, { state: 'ALARM', metric: 'disk', comparison: '>', threshold: 9e10 }),
    ],
  }
}

/** Cluster-wide collections. */
export function seedCluster(): Record<string, Resource[]> {
  return {
    users: [r('u', 'admin', 60 * 24 * 60, { admin: true, totpEnabled: true }), r('u', 'sam', 60 * 24 * 10, { admin: false, totpEnabled: false })],
    roles: [
      r('role', 'viewer', 60 * 24 * 60, { permissions: 'Read everything' }),
      r('role', 'editor', 60 * 24 * 60, { permissions: 'Read and change everything' }),
    ],
    'access-keys': [r('CHAK', 'ci', 60 * 24 * 3, { user: 'sam', status: 'active', lastUsed: ago(30) })],
  }
}

let activityId = 1

/** An activity row, as features/activity returns it. */
export const activityRow = (resourceType: string, resourceId: string, action: string, actor: string, message: string, minutes = 0): Activity => ({
  id: activityId++,
  projectId: projects[0]!.id,
  resourceType,
  resourceId,
  action,
  actor,
  jobId: null,
  message,
  ip: null,
  userAgent: null,
  // The wire carries a string; the typed client's type says Date.
  createdAt: ago(minutes) as unknown as Date,
})

export function seedActivity(instances: Resource[]): Activity[] {
  const cache = instances.find((i) => i.name === 'build-cache')!.id
  return [
    activityRow('instance', cache, 'instance.start.done', 'admin', 'Started build-cache', 2),
    activityRow('instance', cache, 'instance.create.done', 'admin', 'Launched build-cache', 45),
    activityRow('image', 'ami-web-golden', 'image.create.done', 'admin', 'Created image web-golden', 60 * 5),
    activityRow('volume', 'vol-scratch', 'volume.attach.failed', 'sam', 'Could not attach scratch: worker is stopped', 60 * 9),
  ]
}
