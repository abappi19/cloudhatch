import type { Resource } from '../types/resource.type'

/** A resource's status: its `status`, or `state` where the API calls it that (instances, volumes). */
export const statusOf = (r: Resource) => (typeof r.status === 'string' ? r.status : typeof r.state === 'string' ? r.state : undefined)

/** A status on its way somewhere (starting, shutting-down), which the console reloads until it settles. */
export const isMoving = (status: string | undefined) => !!status && (status.endsWith('ing') || status.endsWith('ing-down'))
