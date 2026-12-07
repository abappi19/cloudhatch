import '../types/text-file.type'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { networkInterfaces } from 'node:os'
import { dirname } from 'node:path'
import manifest from '../../../../vendor/powerdns/4.7/manifest.json'
import conf from '../../../../vendor/powerdns/4.7/pdns.conf' with { type: 'text' }
import { distroKey, type OsRelease } from '../utils/os-release.util'
import { type InstallStep, runSteps } from './incus-install.service'
import { machineFacts } from './preflight.service'

/** The PowerDNS API key, root only: the control plane reads it. */
export const POWERDNS_ENV = process.env.CLOUDHATCH_POWERDNS_ENV ?? '/etc/cloudhatch/powerdns.env'
const DATABASE = '/var/lib/cloudhatch/powerdns/powerdns.sqlite3'
const BIND_CONF = '/etc/powerdns/pdns.d/bind.conf'

/**
 * The API key: made into `POWERDNS_ENV` (root only) on the first install and read back after, and put in this
 * process's environment where unset, so call it before core's env loads. Undefined where the file can't be
 * made or read (not root).
 */
export function powerdnsKey(path = POWERDNS_ENV) {
  try {
    if (!existsSync(path)) {
      mkdirSync(dirname(path), { recursive: true })
      writeFileSync(path, `CLOUDHATCH_POWERDNS_API_KEY=${randomBytes(30).toString('base64url')}\n`, { mode: 0o600 })
    }
    const key = readFileSync(path, 'utf8').match(/^CLOUDHATCH_POWERDNS_API_KEY=(.+)$/m)?.[1]
    if (key) process.env.CLOUDHATCH_POWERDNS_API_KEY ??= key
    return key
  } catch {
    return undefined
  }
}

/** The first address of a real interface: PowerDNS answers there, since 127.0.0.53:53 is often systemd-resolved's. */
const listenAddress = () =>
  Object.entries(networkInterfaces())
    .filter(([name]) => !/^(lo|wg|ch|incus|veth|tap|br-int|ovs|genev|docker)/.test(name))
    .flatMap(([, list]) => (list ?? []).filter((a) => a.family === 'IPv4' && !a.internal))[0]?.address ?? '0.0.0.0'

/**
 * The steps that install PowerDNS Authoritative from the distro (vendor/powerdns/4.7) with its SQLite
 * database, the API on 127.0.0.1:8081 behind `key`, and DNS on `address`. Debian and Ubuntu only: on
 * Fedora the backend's schema file path isn't confirmed yet.
 */
export function powerdnsSteps(os: OsRelease, key: string, address = listenAddress()): InstallStep[] {
  if (!manifest.apt.distros.includes(distroKey(os))) throw new Error(`Installing PowerDNS on ${distroKey(os)} is not supported yet.`)
  const config = conf.replace('API_KEY', key).replace('LISTEN_ADDRESS', address)
  return [
    { run: ['apt-get', 'update'] },
    { run: ['apt-get', 'install', '-y', ...manifest.apt.packages] },
    // The package's bind backend config sets bind-* settings, which our launch=gsqlite3 makes unknown, and
    // pdns then won't start. A local diversion moves it aside and keeps it aside through package upgrades.
    { run: ['dpkg-divert', '--local', '--rename', '--add', '--divert', `${BIND_CONF}.disabled-by-cloudhatch`, BIND_CONF] },
    { run: ['mkdir', '-p', dirname(DATABASE)] },
    { run: ['sh', '-c', `test -f ${DATABASE} || sqlite3 ${DATABASE} < ${manifest.apt.schema}`] },
    { run: ['chown', '-R', 'pdns:pdns', dirname(DATABASE)] },
    { write: '/etc/powerdns/pdns.d/cloudhatch.conf', content: config },
    { run: ['chmod', '640', '/etc/powerdns/pdns.d/cloudhatch.conf'] },
    { run: ['chgrp', 'pdns', '/etc/powerdns/pdns.d/cloudhatch.conf'] },
    { run: ['systemctl', 'enable', 'pdns'] },
    { run: ['systemctl', 'restart', 'pdns'] },
  ]
}

/**
 * Gives the control plane its DNS server: the key (into this process's environment too), then, as root,
 * PowerDNS, installed the first time and set up again whenever it isn't running (the steps are safe to rerun).
 */
export async function preparePowerDns(running = () => Bun.spawnSync(['systemctl', 'is-active', '--quiet', 'pdns']).success) {
  const key = powerdnsKey()
  if (!key || process.getuid?.() !== 0 || (existsSync(DATABASE) && running())) return
  const { os } = machineFacts()
  // The DNS service is the only one that needs PowerDNS, so a distro without its package runs without it.
  if (!manifest.apt.distros.includes(distroKey(os))) return console.warn(`PowerDNS has no package cloudhatch knows on ${os.id}, so the DNS service is off.`)
  await runSteps(powerdnsSteps(os, key))
}
