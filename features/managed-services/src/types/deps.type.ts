import type { backupStore } from '@cloudhatch/feature-buckets'
import type { Incus } from '@cloudhatch/incus'

/** What the managed services use from other areas. Each has a default; tests and the app replace them with `configureManaged`. */
export type ManagedDeps = {
  /** The Incus on a node (features/nodes `incusOn`). */
  incus: (nodeId: string) => Incus
  /** The NIC device that puts an instance in a subnet (features/vpcs `nicDevice`). */
  nic: (projectId: string, subnetId: string) => Promise<Record<string, string>>
  /** The project's backup storage in object storage (features/buckets `backupStore`). */
  storage: Pick<typeof backupStore, 'put' | 'get' | 'delete'>
  /** Where the control plane reaches a service's port, given its private address (the same, unless a test moves it). */
  reach: (host: string, port: number) => { host: string; port: number }
  /** Reaches the services' own HTTP APIs (Umami's). */
  fetch: typeof fetch
}
