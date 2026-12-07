/** Where the agent writes the HTTPS listeners' certificates (certificate, chain and key in one PEM) on an edge node. */
export { HAPROXY_CERT_DIR as CERT_DIR } from '@cloudhatch/protocol/haproxy'

/** Seconds between health checks when the group doesn't say. */
export const DEFAULT_CHECK_INTERVAL = 10
