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
  environment: {
    server_version: string
    architectures: string[]
    kernel_version?: string
    /** Where it listens over HTTPS (`host:port`), empty unless `core.https_address` is set, and its TLS certificate (PEM). */
    addresses?: string[]
    certificate?: string
  }
}

/** Where another Incus pulls an image from: its server, the image, and a one-time secret from `images.secret`. */
export type ImagePull = { server: string; fingerprint: string; secret: string; certificate?: string }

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
export type InstanceState = {
  status: string
  network: Record<string, { addresses: { family: 'inet' | 'inet6'; address: string; netmask: string; scope: string }[] }> | null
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
