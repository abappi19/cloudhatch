// What the console reads from the API. Where a route is in the API's `App` type the console uses Eden's
// types instead; these cover the routes still being built, and go away as they land.

/** Every resource has these; each kind adds its own fields, and its status as `status` or `state`. */
export type Resource = { id: string; name: string; status?: string; state?: string; createdAt: string } & Record<string, unknown>

export type InstanceState = 'pending' | 'running' | 'stopping' | 'stopped' | 'rebooting' | 'resizing' | 'shutting-down' | 'terminated' | 'failed'

/** A row of GET /v1/projects/:project/instances (features/instances). */
export type Instance = Resource & {
  projectId: string
  kind: 'vm' | 'container'
  instanceType: string
  imageId: string
  keyPairId: string | null
  userData: string | null
  subnetId: string | null
  nodeId: string | null
  state: InstanceState
}

/** Who is signed in. The admin token from the environment shows as a user named admin. */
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
