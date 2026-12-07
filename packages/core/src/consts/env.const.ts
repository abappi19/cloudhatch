import { dirname, join } from 'node:path'
import { DB_PATH } from '@cloudhatch/db/path'

// The whole environment, read and checked once, when this first loads: it stops with the name of each
// missing or bad variable. Use `env`, never `process.env`. (CLOUDHATCH_DB is read by @cloudhatch/db/path,
// which every user of the database file shares.)
const problems: string[] = []
const read = (name: string, fallback?: string) => {
  const value = process.env[name] ?? fallback
  if (value === undefined || value === '') problems.push(`${name} is not set.`)
  return value ?? ''
}

const portOf = (name: string, fallback: string) => {
  const value = Number(read(name, fallback))
  if (!Number.isInteger(value) || value < 1 || value > 65535) problems.push(`${name} must be a port number.`)
  return value
}
// Plain HTTP for the console and API while there is no certificate (the first-run setup, a home network).
const port = portOf('CLOUDHATCH_PORT', '8080')
// Once public exposure has a certificate: HTTPS for the console and API, and HTTP for ACME challenges and the
// redirect. 443 and 80 by default; on an edge node HAProxy owns those and passes to internal ports here.
const httpsPort = portOf('CLOUDHATCH_HTTPS_PORT', '443')
const httpPort = portOf('CLOUDHATCH_HTTP_PORT', '80')
// The agents' listeners, with the internal CA's certificate: the agent websocket (client certificates only),
// and joining (a new node has no certificate yet).
const agentPort = portOf('CLOUDHATCH_AGENT_PORT', '9444')
const joinPort = portOf('CLOUDHATCH_JOIN_PORT', '9445')
// Optional: people sign in as the users the first-run setup makes. Set, it signs in as a cluster admin, for automation.
const adminToken = process.env.CLOUDHATCH_ADMIN_TOKEN ?? ''
if (adminToken && adminToken.length < 16) problems.push('CLOUDHATCH_ADMIN_TOKEN must be at least 16 characters.')
// Where the control plane's backups go (features/operations): `backups/` beside the database unless set.
const backupDir = process.env.CLOUDHATCH_BACKUP_DIR || join(dirname(DB_PATH), 'backups')
// Where metrics and logs go (features/metrics, features/logs): optional, since a cluster runs without them.
const url = (name: string) => {
  const value = process.env[name] || undefined
  if (value && !URL.canParse(value)) problems.push(`${name} must be a URL, such as http://127.0.0.1:8428.`)
  return value
}
const victoriaMetrics = url('CLOUDHATCH_VICTORIAMETRICS_URL')
// The console and API's public address (https://cloud.example.com), for join tokens, ACME, links and anything
// else that names this cluster to the outside. Unset, each request's own origin is used (utils/public-url.util.ts).
const publicUrl = url('CLOUDHATCH_PUBLIC_URL')
const victoriaLogs = url('CLOUDHATCH_VICTORIALOGS_URL')
// The node's object store (features/buckets, vendor/seaweedfs/<version>/run.sh): the run script's ports on this
// machine unless set, and the control plane's own key on it, which the installer makes. The public URL is the
// address presigned URLs carry, for clients that reach the store by another name.
const s3Url = url('CLOUDHATCH_S3_URL') ?? 'http://127.0.0.1:8333'
const s3 = {
  CLOUDHATCH_S3_URL: s3Url,
  CLOUDHATCH_S3_PUBLIC_URL: url('CLOUDHATCH_S3_PUBLIC_URL') ?? s3Url,
  CLOUDHATCH_S3_FILER_URL: url('CLOUDHATCH_S3_FILER_URL') ?? 'http://127.0.0.1:8888',
  CLOUDHATCH_S3_ADMIN_KEY: process.env.CLOUDHATCH_S3_ADMIN_KEY ?? '',
  CLOUDHATCH_S3_ADMIN_SECRET: process.env.CLOUDHATCH_S3_ADMIN_SECRET ?? '',
  // Signs the control plane's writes to the object store's filer, which asks for a JWT
  CLOUDHATCH_S3_FILER_JWT_KEY: process.env.CLOUDHATCH_S3_FILER_JWT_KEY ?? '',
}

// The cluster's PowerDNS (features/dns-zones, vendor/powerdns/<version>/): its API on this machine unless set,
// the API key the installer makes (zones wait without it), and the name servers every zone lists.
const dns = {
  CLOUDHATCH_POWERDNS_URL: url('CLOUDHATCH_POWERDNS_URL') ?? 'http://127.0.0.1:8081',
  CLOUDHATCH_POWERDNS_API_KEY: process.env.CLOUDHATCH_POWERDNS_API_KEY ?? '',
  CLOUDHATCH_DNS_NAMESERVERS: (process.env.CLOUDHATCH_DNS_NAMESERVERS ?? '')
    .split(',')
    .map((n) => n.trim())
    .filter(Boolean)
    .map((n) => (n.endsWith('.') ? n : `${n}.`)),
}

// The WireGuard overlay between the nodes (features/overlay): on unless set to `off`, as e2e and dev do on
// machines without WireGuard.
const overlay = process.env.CLOUDHATCH_OVERLAY !== 'off'

// The UPLINK bridge OVN networks route out through (features/overlay): its gateway address and block, split
// between DHCP and OVN's routers. Change it when 10.254.254.0/24 is in use on the nodes' networks.
const ovnUplink = process.env.CLOUDHATCH_OVN_UPLINK || '10.254.254.1/24'

// Optional: a block of public addresses the user routes to the cluster (features/vpcs, features/overlay). Elastic
// IPs and OVN load balancers take addresses from it; unset, OVN networks only reach out through NAT.
const ovnPublicRange = process.env.CLOUDHATCH_OVN_PUBLIC_RANGE || undefined
if (ovnPublicRange && !/^(\d{1,3}\.){3}\d{1,3}\/\d{1,2}$/.test(ovnPublicRange))
  problems.push('CLOUDHATCH_OVN_PUBLIC_RANGE must be a CIDR block, such as 203.0.113.0/28.')

if (problems.length) throw new Error(`The environment is not right:\n${problems.join('\n')}`)

export const env = {
  /** The port the API and console listen on over plain HTTP, while there is no certificate. */
  CLOUDHATCH_PORT: port,
  /** The port the API and console listen on over HTTPS, once public exposure has a certificate. */
  CLOUDHATCH_HTTPS_PORT: httpsPort,
  /** The port for ACME challenges and the redirect to HTTPS, while a public domain is set. */
  CLOUDHATCH_HTTP_PORT: httpPort,
  /** The port the node agents' websocket listens on, for agents with a certificate from the internal CA. */
  CLOUDHATCH_AGENT_PORT: agentPort,
  /** The port new nodes join on. */
  CLOUDHATCH_JOIN_PORT: joinPort,
  /** A bearer token that signs in as a cluster admin, for automation; empty when not set. */
  CLOUDHATCH_ADMIN_TOKEN: adminToken,
  /** Where the control plane's backups are written. */
  CLOUDHATCH_BACKUP_DIR: backupDir,
  /** VictoriaMetrics' URL, where instance and node metrics go; undefined when not set. */
  /** The console and API's public address; undefined when not set (publicUrl() then uses the request's origin). */
  CLOUDHATCH_PUBLIC_URL: publicUrl,
  CLOUDHATCH_VICTORIAMETRICS_URL: victoriaMetrics,
  /** VictoriaLogs' URL, where logs go; undefined when not set. */
  CLOUDHATCH_VICTORIALOGS_URL: victoriaLogs,
  /** The object store's S3 and filer URLs and the control plane's key on it; buckets fail without the key. */
  ...s3,
  /** PowerDNS's API URL and key, and the name servers (with trailing dots) its zones list. */
  ...dns,
  /** Whether the control plane keeps the WireGuard overlay between the nodes in sync (CLOUDHATCH_OVERLAY=off turns it off). */
  CLOUDHATCH_OVERLAY: overlay,
  /** The OVN UPLINK bridge's gateway address and block, 10.254.254.1/24 unless set. */
  CLOUDHATCH_OVN_UPLINK: ovnUplink,
  /** The public block routed to the cluster, which elastic IPs and OVN load balancers take addresses from; undefined when not set. */
  CLOUDHATCH_OVN_PUBLIC_RANGE: ovnPublicRange,
}
