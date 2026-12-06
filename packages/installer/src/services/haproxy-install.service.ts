import { appendFileSync, existsSync, mkdirSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import type { OsRelease } from '../utils/os-release.util'
import { initSystem, type InitSystem, startService } from '../utils/init-system.util'
import { nativeInstall, type PackageNames } from '../utils/package-manager.util'
import { type InstallStep, runSteps } from './incus-install.service'
import { machineFacts } from './preflight.service'

/** The settings file the service reads (packaging/systemd/cloudhatch.service). */
export const CLOUDHATCH_ENV = process.env.CLOUDHATCH_ENV_FILE ?? '/etc/cloudhatch/cloudhatch.env'

/** On an edge node HAProxy owns 443 and 80, so the control plane moves to these, where HAProxy passes the console and ACME. */
const EDGE_PORTS = { CLOUDHATCH_HTTPS_PORT: '9443', CLOUDHATCH_HTTP_PORT: '9080' }

/**
 * Moves the control plane's HTTPS and HTTP ports off 443 and 80: adds them to `path` unless it sets them
 * already, and to this process's environment where unset, so call it before core's env loads.
 */
export function edgePorts(path = CLOUDHATCH_ENV) {
  try {
    const text = existsSync(path) ? readFileSync(path, 'utf8') : ''
    const missing = Object.entries(EDGE_PORTS).filter(([name]) => !new RegExp(`^${name}=`, 'm').test(text))
    if (missing.length) {
      mkdirSync(dirname(path), { recursive: true })
      appendFileSync(path, `${text && !text.endsWith('\n') ? '\n' : ''}${missing.map(([name, value]) => `${name}=${value}\n`).join('')}`)
    }
  } catch {
    // Not root: the defaults stand, as on a machine without HAProxy.
  }
  for (const [name, value] of Object.entries(EDGE_PORTS)) process.env[name] ??= value
}

/** HAProxy under each package manager. */
export const HAPROXY: PackageNames = {
  apt: ['haproxy'],
  dnf: ['haproxy'],
  pacman: ['haproxy'],
  zypper: ['haproxy'],
  apk: ['haproxy'],
  xbps: ['haproxy'],
  emerge: ['net-proxy/haproxy'],
}

/** The steps that install HAProxy from the distro (vendor/haproxy/2.6) and start it; the agent writes its config. */
export function haproxySteps(os: OsRelease, which?: (bin: string) => string | null, init: InitSystem = initSystem()): InstallStep[] {
  return [...nativeInstall(os, 'HAProxy', HAPROXY, which), ...startService(init, { systemd: 'haproxy', openrc: 'haproxy' })]
}

/** Makes this machine an edge: the control plane's ports moved, then, as root and once, HAProxy. */
export async function prepareEdge() {
  if (process.getuid?.() !== 0) return
  edgePorts()
  if (!Bun.which('haproxy')) await runSteps(haproxySteps(machineFacts().os))
}
