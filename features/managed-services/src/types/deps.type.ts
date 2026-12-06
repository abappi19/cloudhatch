import type { InstanceStatePut, Operation } from '@cloudhatch/incus'
import type { Command, OciInstancesPost } from '@cloudhatch/managed'

/**
 * What the jobs need from the Incus project a cloudhatch project maps to. `get`, `setState`, `delete` and
 * `wait` are @cloudhatch/incus as it is; an OCI `create`, `update` (PATCH config), `address` (eth0's IPv4
 * from the instance state) and `exec` (with stdin and recorded stdout) still have to be added there.
 */
export type ManagedIncus = {
  create(spec: OciInstancesPost): Promise<Operation>
  /** Throws IncusError 404 when there is no such instance. */
  get(name: string): Promise<{ status: string }>
  setState(name: string, state: InstanceStatePut): Promise<Operation>
  update(name: string, config: Record<string, string>): Promise<Operation>
  delete(name: string): Promise<Operation>
  wait(operation: string): Promise<Operation>
  address(name: string): Promise<string | undefined>
  exec(name: string, command: Command, input?: Blob): Promise<{ exitCode: number; output: Blob }>
}

/** What the managed services use from other areas, given once by the app with `configureManaged`. */
export type ManagedDeps = {
  incus: (projectId: string) => ManagedIncus
  /** The NIC device that puts an instance in a subnet (features/vpcs `nicDevice`). */
  nic: (projectId: string, subnetId: string) => Promise<Record<string, string>>
  /** The project's backup storage in object storage (features/buckets). */
  storage: { put(projectId: string, key: string, body: Blob): Promise<void>; get(projectId: string, key: string): Promise<Blob> }
  /** Reaches the services' own HTTP APIs (Umami's); tests swap it. */
  fetch?: typeof fetch
}
