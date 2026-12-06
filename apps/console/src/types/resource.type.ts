// What the console reads from the API. Where a route is in the API's `App` type the console uses Eden's
// types instead; these cover the routes still being built, and go away as they land.

/** Every resource has these; each kind adds its own fields. */
export type Resource = { id: string; name: string; status?: string; createdAt: string } & Record<string, unknown>

export type InstanceStatus = 'pending' | 'running' | 'stopping' | 'stopped' | 'starting' | 'rebooting' | 'terminating' | 'terminated' | 'error'

export type Instance = Resource & {
  status: InstanceStatus
  type: string
  image: string
  keyPair: string | null
  vpc: string
  subnet: string
  securityGroups: string[]
  privateIp: string | null
  publicIp: string | null
  node: string | null
  diskGb: number
  volumes: { id: string; name: string; sizeGb: number; device: string }[]
}

export type Project = { id: string; name: string }

export type Me = { id: string; username: string; admin: boolean }

/** One row of GET /v1/projects/:project/activity (features/activity). `action` ends in how it went, such as `instance.create.done`. */
export type Activity = {
  id: number
  projectId: string | null
  resourceType: string
  resourceId: string
  action: string
  actor: string
  jobId: string | null
  message: string | null
  createdAt: string
}

/** One metric over time, oldest first: [ISO time, value]. */
export type Series = { name: string; unit: string; points: [string, number][] }

export type NodeRole = 'control' | 'compute' | 'storage' | 'edge'
