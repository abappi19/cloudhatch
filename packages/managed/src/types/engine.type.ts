/** A vendor/<engine>/<version>/manifest.json: the OCI image an engine version runs, pinned by digest. */
export type VendorManifest = {
  name: string
  version: string
  licence: string
  source: Record<string, string>
  install: string
  /** Our own image, built from this file in the folder; until it is published, `oci.digest` is empty and the version can't be used. */
  build?: string
  oci: { server: string; repository: string; tag: string; digest: string; platforms: Record<string, string> }
}

/** The admin user and password the framework makes for each service. */
export type Credentials = { username: string; password: string }

/** A command run inside the service's instance, with its environment. `shell: false` for an image without a shell; it then takes no input. */
export type Command = { command: string[]; env?: Record<string, string>; shell?: false }

/** For an engine whose clients sign in with tokens the API issues (`tokenAuth`): where to get them, and the key that verifies them. */
export type TokenAuth = { serviceId: string; realm: string; publicKey: string }

/** A bucket of the service's own on the object store, with a key that reaches only it (`objectStorage`). */
export type S3Target = { endpoint: string; region: string; bucket: string; accessKeyId: string; secretAccessKey: string }

/** A service made from another's backups at a point in time, for an engine with `pointInTime`. */
export type RestoreFrom = { serviceId: string; time: string }

/** What the framework gives an engine besides its credentials, as the engine asks for it. */
export type EngineContext = { serviceId: string; tokenAuth?: TokenAuth; s3?: S3Target; restoreFrom?: RestoreFrom }

/**
 * How the databases and users API talks to an SQL engine: its client command for one statement, how its
 * rows split, and each statement. Names were checked by the API (letters, digits, underscores), and
 * passwords reach the engine only as hashes.
 */
export type SqlDialect = {
  client: (credentials: Credentials, statement: string) => Command
  separator: string
  listDatabases: string
  createDatabase: (name: string, owner?: string) => string
  dropDatabase: (name: string) => string
  listUsers: string
  createUser: (name: string, password: string) => string
  setPassword: (name: string, password: string) => string
  dropUser: (name: string) => string
}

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
  config: (credentials: Credentials, linked?: Linked, context?: EngineContext) => Record<string, string>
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
  /** It can be published on the edge over HTTPS at a hostname of the project's, with an ACME certificate. */
  https?: boolean
  /**
   * It keeps data in a bucket (`context.s3`), so the data outlives the node: one of its own, or with
   * `'project'` one the project's services of this engine share (kept until the project goes), so one can
   * read another's.
   */
  objectStorage?: boolean | 'project'
  /** Commands run once after the first health check passes, such as setting up its backup repository. */
  afterStart?: (credentials: Credentials) => Command[]
  /** It has databases and users the API manages. */
  sql?: SqlDialect
  /** A new service can be made from this one's backups at any point in time since (`context.restoreFrom`). */
  pointInTime?: boolean
  /** Files written into the instance before it first starts, by path, such as its config. */
  files?: (credentials: Credentials, context: EngineContext) => Record<string, string>
  /** Runs once the service is healthy, through its HTTP API at `base`: sets the generated credentials. */
  setup?: (base: string, credentials: Credentials, fetcher: typeof fetch) => Promise<void>
}
