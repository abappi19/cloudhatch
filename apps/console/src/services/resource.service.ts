import { inProject } from '../queries/resource.query'
import type { Resource } from '../types/resource.type'
import { api, ok } from './api.service'

const managed = (p: string, r: Resource) => ok(inProject(p)['managed-services']({ service: r.id }).delete())

/** How a row of each kind is deleted. A kind missing here has no delete in the API. */
const REMOVE: Record<string, (project: string, row: Resource) => Promise<unknown>> = {
  instances: (p, r) => ok(inProject(p).instances({ id: r.id }).delete()),
  images: (p, r) => ok(inProject(p).images({ id: r.id }).delete()),
  'key-pairs': (p, r) => ok(inProject(p)['key-pairs']({ id: r.id }).delete()),
  'autoscaling-groups': (p, r) => ok(inProject(p)['autoscaling-groups']({ group: r.id }).delete()),
  volumes: (p, r) => ok(inProject(p).volumes({ volume: r.id }).delete()),
  snapshots: (p, r) => ok(inProject(p).snapshots({ snapshot: r.id }).delete()),
  'instance-snapshots': (p, r) => ok(inProject(p)['instance-snapshots']({ snapshot: r.id }).delete()),
  'dns-zones': (p, r) => ok(inProject(p)['dns-zones']({ zone: r.id }).delete()),
  secrets: (p, r) => ok(inProject(p).secrets({ secret: r.id }).delete()),
  buckets: (p, r) => ok(inProject(p).buckets({ bucket: r.id }).delete()),
  vpcs: (p, r) => ok(inProject(p).vpcs({ vpc: r.id }).delete()),
  subnets: (p, r) =>
    ok(
      inProject(p)
        .vpcs({ vpc: String(r.vpcId) })
        .subnets({ subnet: r.id })
        .delete(),
    ),
  'security-groups': (p, r) => ok(inProject(p)['security-groups']({ group: r.id }).delete()),
  'elastic-ips': (p, r) => ok(inProject(p)['elastic-ips']({ eip: r.id }).delete()),
  'target-groups': (p, r) => ok(inProject(p)['target-groups']({ tg: r.id }).delete()),
  'load-balancers': (p, r) => ok(inProject(p)['load-balancers']({ lb: r.id }).delete()),
  postgres: managed,
  valkey: managed,
  queues: managed,
  'analytics-sites': (p, r) => ok(inProject(p).analytics.sites({ site: r.id }).delete()),
  alarms: (p, r) => ok(inProject(p).alarms({ alarm: r.id }).delete()),
  sites: (p, r) => ok(inProject(p).sites({ site: r.id }).delete()),
  // Stacks go by name.
  stacks: (p, r) => ok(inProject(p).stacks({ stack: r.name }).delete()),
  schedules: (p, r) => ok(inProject(p).schedules({ schedule: r.id }).delete()),
  registries: managed,
  users: (_, r) => ok(api.v1.iam.users({ user: r.id }).delete()),
  'access-keys': (_, r) => ok(api.v1.iam['access-keys']({ key: r.id }).delete()),
}

export const canDelete = (kind: string) => kind in REMOVE

export const deleteResource = (project: string, kind: string, row: Resource) => REMOVE[kind]!(project, row)
