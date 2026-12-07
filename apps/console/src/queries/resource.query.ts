import { api, ok } from '../services/api.service'
import type { Resource } from '../types/resource.type'

/** A project's part of the typed client. */
export const inProject = (project: string) => api.v1.projects({ project })

// The managed services of one engine; Postgres, ElastiCache (Valkey) and Queues are each one engine's list.
const managed = (engine: string) => async (project: string) => (await ok(inProject(project)['managed-services'].get())).filter((s) => s.engine === engine)

// Every VPC's subnets, since the API keeps subnets under their VPC.
async function allSubnets(project: string) {
  const vpcs = await ok(inProject(project).vpcs.get())
  return (await Promise.all(vpcs.map((v) => ok(inProject(project).vpcs({ vpc: v.id }).subnets.get())))).flat()
}

/** How each kind's list is read. The console's kind (its URL) maps to the API's route here and only here. */
const LIST: Record<string, (project: string) => Promise<unknown[]>> = {
  instances: (p) => ok(inProject(p).instances.get()),
  images: (p) => ok(inProject(p).images.get()),
  'key-pairs': (p) => ok(inProject(p)['key-pairs'].get()),
  'autoscaling-groups': (p) => ok(inProject(p)['autoscaling-groups'].get()),
  volumes: (p) => ok(inProject(p).volumes.get()),
  snapshots: (p) => ok(inProject(p).snapshots.get()),
  'instance-snapshots': (p) => ok(inProject(p)['instance-snapshots'].get()),
  'dns-zones': (p) => ok(inProject(p)['dns-zones'].get()),
  secrets: (p) => ok(inProject(p).secrets.get()),
  buckets: (p) => ok(inProject(p).buckets.get()),
  vpcs: (p) => ok(inProject(p).vpcs.get()),
  subnets: allSubnets,
  'security-groups': (p) => ok(inProject(p)['security-groups'].get()),
  'elastic-ips': (p) => ok(inProject(p)['elastic-ips'].get()),
  'target-groups': (p) => ok(inProject(p)['target-groups'].get()),
  'load-balancers': (p) => ok(inProject(p)['load-balancers'].get()),
  postgres: managed('postgresql'),
  valkey: managed('valkey'),
  queues: managed('nats'),
  'analytics-sites': (p) => ok(inProject(p).analytics.sites.get()),
  alarms: (p) => ok(inProject(p).alarms.get()),
  schedules: (p) => ok(inProject(p).schedules.get()),
  stacks: (p) => ok(inProject(p).stacks.get()),
  // Sites have no name; the console's tables show the hostname as the name.
  sites: async (p) => (await ok(inProject(p).sites.get())).map((s) => ({ ...s, name: s.hostname })),
  registries: managed('zot'),
  // Users have no name field; the console's tables show their username as the name.
  users: async () => (await ok(api.v1.iam.users.get())).map((u) => ({ ...u, name: u.username })),
  'access-keys': () => ok(api.v1.iam['access-keys'].get()),
}

export const listProjects = () => ok(api.v1.projects.get())

/** A kind's rows. A kind the API has no list for (roles) reads as empty. */
export const listResources = async <T extends Resource = Resource>(project: string, kind: string) => ((await LIST[kind]?.(project)) ?? []) as T[]

/** A project's activity, newest first, or one resource's. */
export const listActivity = (project: string, resourceId?: string) => ok(inProject(project).activity.get({ query: resourceId ? { resourceId } : {} }))
