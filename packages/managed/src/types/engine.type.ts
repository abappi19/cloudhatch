import type { InstancesPost } from '@cloudhatch/incus'

/** A vendor/<engine>/<version>/manifest.json: the OCI image an engine version runs, pinned by digest. */
export type VendorManifest = {
  name: string
  version: string
  licence: string
  source: Record<string, string>
  install: string
  oci: { server: string; repository: string; tag: string; digest: string; platforms: Record<string, string> }
}

/** The admin user and password the framework makes for each service. */
export type Credentials = { username: string; password: string }

/** A command run inside the service's instance, with its environment. */
export type Command = { command: string[]; env?: Record<string, string> }

/** The service an engine `requires`, once it is available: where it listens and how to sign in. */
export type Linked = { host: string; port: number; credentials: Credentials }

/**
 * One engine of the managed services. Adding an engine is a new file in consts/engines/, its manifests in
 * vendor/<engine>/<version>/, and one line in engines.const.ts.
 */
export type Engine = {
  title: string
  category: 'database' | 'cache' | 'queue' | 'analytics'
  /** The versions offered, newest last, each with its vendor manifest. */
  versions: Record<string, VendorManifest>
  /** The port clients connect to. */
  port: number
  /** The Incus config the image runs with (`environment.*`, `oci.entrypoint`), from the generated credentials. */
  config: (credentials: Credentials, linked?: Linked) => Record<string, string>
  /** Exits 0 once the service answers. */
  health: (credentials: Credentials) => Command
  /** Writes a backup to stdout, and, when the engine can, restores one from stdin. */
  backup?: { dump: (credentials: Credentials) => Command; restore?: (credentials: Credentials) => Command }
  /** What a client connects with, given the service's address. */
  url: (credentials: Credentials, host: string) => string
  /** Another engine this one stores its data in, created with it as `<name>-db`. */
  requires?: { engine: string; version: string }
  /** Runs once the service is healthy, through its HTTP API at `base`: sets the generated credentials. */
  setup?: (base: string, credentials: Credentials, fetcher: typeof fetch) => Promise<void>
}

/** What Incus is asked to create: an OCI app container, which @cloudhatch/incus's `InstancesPost` doesn't type yet. */
export type OciInstancesPost = Omit<InstancesPost, 'source'> & { source: { type: 'image'; protocol: 'oci'; server: string; alias: string } }
