import type { Activity, Instance, Project, Resource } from '../types/resource.type'

// The mock layer's starting data: one cluster with two projects and a few of everything.
const ago = (minutes: number) => new Date(Date.now() - minutes * 60_000).toISOString()
const hex = () => Array.from({ length: 17 }, () => Math.floor(Math.random() * 16).toString(16)).join('')

/** A new ID in the API's form: a type prefix and 17 hex characters. */
export const mockId = (prefix: string) => `${prefix}-${hex()}`

// The same sizes as features/instance-types.
export const instanceTypes = [
  { name: 't-nano', cpus: 1, memoryMb: 512, diskGb: 10 },
  { name: 't-micro', cpus: 1, memoryMb: 1024, diskGb: 10 },
  { name: 't-small', cpus: 1, memoryMb: 2048, diskGb: 20 },
  { name: 't-medium', cpus: 2, memoryMb: 4096, diskGb: 40 },
  { name: 't-large', cpus: 2, memoryMb: 8192, diskGb: 80 },
  { name: 't-xlarge', cpus: 4, memoryMb: 16384, diskGb: 160 },
  { name: 't-2xlarge', cpus: 8, memoryMb: 32768, diskGb: 320 },
]

export const projects: Project[] = [
  { id: 'p-0a1b2c3d4e5f60718', name: 'default' },
  { id: 'p-1f2e3d4c5b6a79808', name: 'staging' },
]

const instance = (name: string, status: Instance['status'], ip: number, minutes: number, extra: Partial<Instance> = {}): Instance => ({
  id: mockId('i'),
  name,
  status,
  type: 't-small',
  image: 'debian-12',
  keyPair: 'laptop',
  vpc: 'vpc-default',
  subnet: 'subnet-a',
  securityGroups: ['default'],
  privateIp: `10.0.1.${ip}`,
  publicIp: status === 'running' ? `203.0.113.${ip}` : null,
  node: 'node-1',
  diskGb: 20,
  volumes: [{ id: mockId('vol'), name: `${name}-root`, sizeGb: 20, device: '/dev/sda' }],
  createdAt: ago(minutes),
  ...extra,
})

const r = (prefix: string, name: string, minutes: number, extra: Record<string, unknown> = {}): Resource => ({
  id: mockId(prefix),
  name,
  createdAt: ago(minutes),
  ...extra,
})

/** Every collection under /v1/projects/:project, keyed by kind. Only the first project has rows. */
export function seed(): Record<string, Resource[]> {
  return {
    instances: [
      instance('web-1', 'running', 11, 60 * 26),
      instance('web-2', 'running', 12, 60 * 26),
      instance('worker', 'stopped', 20, 60 * 72, { type: 't-medium' }),
      instance('build-cache', 'running', 31, 45, { type: 't-large', image: 'ubuntu-24.04' }),
    ],
    images: [
      r('img', 'debian-12', 60 * 24 * 30, { os: 'Debian 12', arch: 'x86_64', sizeGb: 2, visibility: 'public', status: 'available' }),
      r('img', 'ubuntu-24.04', 60 * 24 * 30, { os: 'Ubuntu 24.04', arch: 'x86_64', sizeGb: 3, visibility: 'public', status: 'available' }),
      r('img', 'alpine-3.20', 60 * 24 * 30, { os: 'Alpine 3.20', arch: 'x86_64', sizeGb: 1, visibility: 'public', status: 'available' }),
      r('img', 'web-golden', 60 * 5, { os: 'Debian 12', arch: 'x86_64', sizeGb: 4, visibility: 'private', status: 'available' }),
    ],
    'key-pairs': [
      r('key', 'laptop', 60 * 24 * 9, { fingerprint: 'SHA256:q8vJ2c0V3kq1pX5Yt2yOe7r6wq9Rz1fE4mY0aB3cD5g', type: 'ed25519' }),
      r('key', 'ci', 60 * 24 * 2, { fingerprint: 'SHA256:Zx7c1Lr0Bq4Nw8Ue2Ka6Hs3Pd9Vf5Tg1Ym2Jo0Ri4Wc', type: 'ed25519' }),
    ],
    'autoscaling-groups': [r('asg', 'web', 60 * 24, { status: 'active', min: 2, max: 6, desired: 2, current: 2 })],
    volumes: [
      r('vol', 'db-data', 60 * 24 * 3, { status: 'in-use', sizeGb: 100, attachedTo: 'worker', pool: 'default' }),
      r('vol', 'scratch', 60 * 3, { status: 'available', sizeGb: 50, attachedTo: null, pool: 'default' }),
    ],
    snapshots: [r('snap', 'db-data-nightly', 60 * 8, { status: 'completed', sizeGb: 100, source: 'db-data' })],
    buckets: [
      r('bkt', 'assets', 60 * 24 * 14, { objects: 1204, sizeBytes: 3_221_225_472, versioning: true, access: 'private' }),
      r('bkt', 'backups', 60 * 24 * 40, { objects: 88, sizeBytes: 64_424_509_440, versioning: false, access: 'private' }),
    ],
    vpcs: [r('vpc', 'vpc-default', 60 * 24 * 60, { status: 'available', cidr: '10.0.0.0/16', subnets: 2 })],
    subnets: [
      r('subnet', 'subnet-a', 60 * 24 * 60, { status: 'available', cidr: '10.0.1.0/24', vpc: 'vpc-default', freeIps: 247 }),
      r('subnet', 'subnet-b', 60 * 24 * 60, { status: 'available', cidr: '10.0.2.0/24', vpc: 'vpc-default', freeIps: 251 }),
    ],
    'security-groups': [
      r('sg', 'default', 60 * 24 * 60, { vpc: 'vpc-default', inboundRules: 1, outboundRules: 1, description: 'Traffic between members, and all outbound' }),
      r('sg', 'web', 60 * 24 * 20, { vpc: 'vpc-default', inboundRules: 3, outboundRules: 1, description: 'HTTP, HTTPS and SSH in' }),
    ],
    'elastic-ips': [r('eip', 'web-ip', 60 * 24 * 20, { status: 'associated', address: '203.0.113.11', instance: 'web-1' })],
    'load-balancers': [r('lb', 'web-lb', 60 * 24 * 20, { status: 'active', kind: 'http', address: '203.0.113.40', targets: 2 })],
    postgres: [r('pg', 'app-db', 60 * 24 * 12, { status: 'available', version: '17', sizeGb: 20, endpoint: 'app-db.pg.internal:5432' })],
    valkey: [r('vk', 'sessions', 60 * 24 * 12, { status: 'available', version: '8.1', memoryMb: 512, endpoint: 'sessions.valkey.internal:6379' })],
    queues: [r('q', 'emails', 60 * 24 * 7, { status: 'active', messages: 14, inFlight: 2 })],
    'analytics-sites': [r('site', 'example.org', 60 * 24 * 30, { status: 'active', visitors24h: 1832, pageviews24h: 5120 })],
    alarms: [
      r('alarm', 'web cpu high', 60 * 24 * 4, { status: 'ok', metric: 'cpu', threshold: '> 80% for 5 minutes' }),
      r('alarm', 'disk almost full', 60 * 24 * 4, { status: 'alarm', metric: 'disk', threshold: '> 90%' }),
    ],
  }
}

/** Cluster-wide collections under /v1. */
export function seedCluster(): Record<string, Resource[]> {
  return {
    users: [r('u', 'admin', 60 * 24 * 60, { admin: true, totp: true }), r('u', 'sam', 60 * 24 * 10, { admin: false, totp: false })],
    roles: [
      r('role', 'viewer', 60 * 24 * 60, { permissions: 'Read everything' }),
      r('role', 'editor', 60 * 24 * 60, { permissions: 'Read and change everything' }),
    ],
    'access-keys': [r('CHAK', 'ci', 60 * 24 * 3, { user: 'sam', status: 'active', lastUsed: ago(30) })],
  }
}

let activityId = 1

/** An activity row, newest first in the list. */
export const activityRow = (resourceType: string, resourceId: string, action: string, actor: string, message: string, minutes = 0): Activity => ({
  id: activityId++,
  projectId: projects[0]!.id,
  resourceType,
  resourceId,
  action,
  actor,
  jobId: null,
  message,
  createdAt: ago(minutes),
})

export function seedActivity(instances: Resource[]): Activity[] {
  const cache = instances.find((i) => i.name === 'build-cache')!.id
  return [
    activityRow('instance', cache, 'instance.start.done', 'admin', 'Started build-cache', 2),
    activityRow('instance', cache, 'instance.create.done', 'admin', 'Launched build-cache', 45),
    activityRow('image', 'img-web-golden', 'image.create.done', 'admin', 'Created image web-golden', 60 * 5),
    activityRow('volume', 'vol-scratch', 'volume.attach.failed', 'sam', 'Could not attach scratch: worker is stopped', 60 * 9),
  ]
    .reverse()
    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
}
