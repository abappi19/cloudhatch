// The one call an agent answers itself instead of passing it to Incus: a `call` frame with method PUT and
// this path asks an edge node to replace its HAProxy config and certificates, check them and reload.
// The `result` is 200 when the new config runs, or an error (the last good config stays) with the output.
// An older agent answers 403, as for any path outside /1.0.

export const HAPROXY_PATH = '/cloudhatch/haproxy'

/** Where the config and the HTTPS listeners' certificates go on an edge node. */
export const HAPROXY_CONFIG = '/etc/haproxy/haproxy.cfg'
export const HAPROXY_CERT_DIR = '/etc/cloudhatch/haproxy/certs'

/** A certificate file name, a load balancer's with its port, a site's or a registry's, so it can't point outside the directory. */
export const CERT_FILE = /^(lb-[0-9a-f]{17}-\d{1,5}|(site|registry)-[0-9a-f]{17})\.pem$/

/** The call's body: the whole config, and every certificate file by name (each its certificate, chain and key). */
export type HaproxyFiles = { config: string; certificates: Record<string, string> }

/** Whether a call's body is HaproxyFiles, with safe file names: the agent writes them as root. */
export function isHaproxyFiles(body: unknown): body is HaproxyFiles {
  const { config, certificates } = (body ?? {}) as Partial<HaproxyFiles>
  return (
    typeof config === 'string' &&
    typeof certificates === 'object' &&
    certificates !== null &&
    Object.entries(certificates).every(([name, pem]) => CERT_FILE.test(name) && typeof pem === 'string')
  )
}
