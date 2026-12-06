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

/** A command run inside the service's instance, with its environment. `shell: false` for an image without a shell; it then takes no input. */
export type Command = { command: string[]; env?: Record<string, string>; shell?: false }

/** For an engine whose clients sign in with tokens the API issues (`tokenAuth`): where to get them, and the key that verifies them. */
export type TokenAuth = { serviceId: string; realm: string; publicKey: string }

/** The service an engine `requires`, once it is available: where it listens and how to sign in. */
export type Linked = { host: string; port: number; credentials: Credentials }

/**
 * One engine of the managed services. Adding an engine is a new file in consts/engines/, its manifests in
 * vendor/<engine>/<version>/, and one line in engines.const.ts.
 */
export type Engine = {
  title: string
  category: 'database' | 'cache' | 'queue' | 'analytics' | 'registry'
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
  /** Clients sign in with ES256 tokens the API signs (`/v1/registry/token`), granting what their project role allows. */
  tokenAuth?: boolean
  /** Files written into the instance before it first starts, by path, such as its config. */
  files?: (credentials: Credentials, tokenAuth?: TokenAuth) => Record<string, string>
  /** Runs once the service is healthy, through its HTTP API at `base`: sets the generated credentials. */
  setup?: (base: string, credentials: Credentials, fetcher: typeof fetch) => Promise<void>
}
