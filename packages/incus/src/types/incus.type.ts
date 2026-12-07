// The parts of the Incus REST API (https://linuxcontainers.org/incus/docs/main/rest-api/) cloudhatch uses.
// Field names are Incus's own.

/** Every Incus answer: `sync` carries the result in `metadata`, `async` an operation, `error` the error. */
export type IncusResponse<T> =
  | { type: 'sync'; status: string; status_code: number; metadata: T }
  | { type: 'async'; status: string; status_code: number; operation: string; metadata: Operation }
  | { type: 'error'; error: string; error_code: number }

export type Server = {
  api_version: string
  auth: 'trusted' | 'untrusted'
  environment: { server_version: string; architectures: string[]; kernel_version?: string; driver?: string } // driver: the instance drivers that work, `lxc | qemu`
}

export type InstanceType = 'container' | 'virtual-machine'

export type Instance = {
  name: string
  type: InstanceType
  status: string // Running, Stopped, Frozen, Error …
  status_code: number
  architecture: string
  config: Record<string, string>
  devices: Record<string, Record<string, string>>
  profiles: string[]
  project: string
  location: string
  created_at: string
}

export type InstancesPost = {
  name: string
  type: InstanceType
  source: { type: 'image'; alias?: string; fingerprint?: string; server?: string; protocol?: 'simplestreams' | 'incus' | 'oci' } | { type: 'none' }
  /** A size such as `t2.micro` or `c2-m4` (2 CPUs, 4 GiB); Incus maps it to limits. */
  instance_type?: string
  config?: Record<string, string>
  devices?: Record<string, Record<string, string>>
  profiles?: string[]
  start?: boolean
}

/** PUT replaces the instance's config, devices and profiles; send back what a GET gave, changed. */
export type InstancePut = { config: Record<string, string>; devices: Record<string, Record<string, string>>; profiles: string[]; description?: string }

/** A command to run in an instance. Its stdout and stderr are recorded: the ended operation's `metadata.output` names them and `metadata.return` is the exit code. */
export type InstanceExecPost = { command: string[]; environment?: Record<string, string>; cwd?: string }

/** An instance's live state: its network interfaces and their addresses, among others. */
/** `GET /1.0/instances/<name>/state`: what the instance is doing and using. Usage is absent while it is stopped. */
export type InstanceState = {
  status: string
  cpu?: { usage: number } // nanoseconds of CPU time since it started
  memory?: { usage: number } // bytes
  disk?: Record<string, { usage: number }> // bytes, per disk device
  network: Record<
    string,
    {
      addresses: { family: 'inet' | 'inet6'; address: string; netmask: string; scope: string }[]
      counters: { bytes_received: number; bytes_sent: number }
    }
  > | null
}

/** A snapshot of an instance: its disk, config and devices when it was taken. */
export type InstanceSnapshot = {
  name: string
  created_at: string
  stateful: boolean
  config: Record<string, string>
  devices: Record<string, Record<string, string>>
}

export type InstanceStatePut = { action: 'start' | 'stop' | 'restart' | 'freeze' | 'unfreeze'; timeout?: number; force?: boolean }

export type Operation = {
  id: string
  class: 'task' | 'websocket' | 'token'
  status: string // Running, Success, Failure, Cancelled
  status_code: number
  err: string
  resources: Record<string, string[]> | null
  metadata: Record<string, unknown> | null
}
