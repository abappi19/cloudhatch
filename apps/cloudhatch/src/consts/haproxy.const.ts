import { join } from 'node:path'
import { HAPROXY_CERT_DIR, HAPROXY_CONFIG } from '@cloudhatch/protocol/haproxy'

// Set CLOUDHATCH_HAPROXY_DIR (e2e, dev) to write the edge's HAProxy config and certificates under that folder
// instead, without checking or reloading HAProxy, so the agent needs neither root nor HAProxy.
const dir = process.env.CLOUDHATCH_HAPROXY_DIR

/** Where the agent writes the edge's HAProxy files, and whether it checks and reloads HAProxy after. */
export const HAPROXY_FILES = dir
  ? { config: join(dir, 'haproxy.cfg'), certDir: join(dir, 'certs'), reload: false }
  : { config: HAPROXY_CONFIG, certDir: HAPROXY_CERT_DIR, reload: true }
