import type { backupStore } from '@cloudhatch/feature-buckets'
import type { Incus } from '@cloudhatch/incus'
import type { S3Target } from '@cloudhatch/managed'

/** What the managed services use from other areas. Each has a default; tests and the app replace them with `configureManaged`. */
export type ManagedDeps = {
  /** The Incus on a node (features/nodes `incusOn`). */
  incus: (nodeId: string) => Incus
  /** The NIC device that puts an instance in a subnet (features/vpcs `nicDevice`). */
  nic: (projectId: string, subnetId: string) => Promise<Record<string, string>>
  /** The project's backup storage in object storage (features/buckets `backupStore`). */
  storage: Pick<typeof backupStore, 'put' | 'get' | 'delete'>
  /**
   * A bucket of the service's own, with a key scoped to it, for engines with `objectStorage`; `revoke` drops
   * both. Both safe to run twice. Wanted from features/buckets; none by default until it offers them.
   */
  serviceBucket: { grant(projectId: string, name: string): Promise<S3Target>; revoke(projectId: string, name: string): Promise<void> }
  /** Rewrites the edge nodes' HAProxy config, the registries' part (`registryHaproxy`) included (features/load-balancers). */
  applyEdge: () => Promise<void>
  /** A certificate for `hostname` from the ACME CA, its key sealed (features/exposure `issueCertificate`). */
  issueCertificate: (hostname: string) => Promise<{ certificate: string; privateKey: string; expiresAt: Date }>
  /** Whether `hostname` is in one of the project's DNS zones, which proves it is theirs (features/dns-zones `ownsZone`). */
  ownsZone: (projectId: string, hostname: string) => Promise<boolean>
  /** Where the control plane reaches a service's port, given its private address (the same, unless a test moves it). */
  reach: (host: string, port: number) => { host: string; port: number }
  /** Reaches the services' own HTTP APIs (Umami's). */
  fetch: typeof fetch
}
