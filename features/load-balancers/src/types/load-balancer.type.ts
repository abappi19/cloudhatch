/** A rule on an HTTP(S) listener: requests matching the host and path prefix go to its target group. */
export type ListenerRule = { host?: string; pathPrefix?: string; targetGroupId: string }

/** A port the load balancer listens on. tcp for a network load balancer, http and https for an application one. */
export type Listener = { protocol: 'tcp' | 'http' | 'https'; port: number; targetGroupId: string; rules?: ListenerRule[] }

/** Where a target group sends traffic: an address in its VPC, on `port` or the group's port. */
export type Target = { address: string; port?: number; instanceId?: string }

/** How targets are checked: an HTTP GET of `path` (http groups) or a TCP connect, every `intervalSeconds`. */
export type HealthCheck = { path?: string; intervalSeconds?: number }
