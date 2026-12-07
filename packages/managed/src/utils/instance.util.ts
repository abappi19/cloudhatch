import { sizes, type Size } from '../consts/sizes.const'
import type { InstancesPost } from '@cloudhatch/incus'
import type { Credentials, Engine, EngineContext, Linked } from '../types/engine.type'

/** New admin credentials: `admin` and 32 random base64url characters, safe in URLs and command lines. */
export const newCredentials = (): Credentials => ({
  username: 'admin',
  password: Buffer.from(crypto.getRandomValues(new Uint8Array(24))).toString('base64url'),
})

type Spec = {
  name: string
  version: string
  size: Size
  storageGb: number
  nic: Record<string, string>
  credentials: Credentials
  linked?: Linked
  context?: EngineContext
}

/** The Incus instance that runs `engine`: its image pinned by digest, its size, its disk and its NIC, started. */
export function instanceSpec(engine: Engine, { name, version, size, storageGb, nic, credentials, linked, context }: Spec): InstancesPost {
  const { oci } = engine.versions[version]!
  return {
    name,
    type: 'container',
    source: { type: 'image', protocol: 'oci', server: oci.server, alias: `${oci.repository}@${oci.digest}` },
    config: { ...engine.config(credentials, linked, context), ...limits(size) },
    devices: { eth0: nic, root: { type: 'disk', path: '/', pool: 'default', size: `${storageGb}GiB` } },
    start: true,
  }
}

/** The Incus limits for a size, which a resize applies to the running instance. */
export const limits = (size: Size) => ({ 'limits.cpu': String(sizes[size].cpus), 'limits.memory': `${sizes[size].memoryMb}MiB` })
