import { chmodSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { INCUS } from '../consts/incus.const'
import type { PackageManifest } from '../types/manifest.type'
import { initSystem, type InitSystem, startService } from '../utils/init-system.util'
import { distroKey, type OsRelease } from '../utils/os-release.util'
import { installPackages, packageManager, type PackageNames } from '../utils/package-manager.util'
import { preseed, type ClusterMember, type StorageDriver } from '../utils/preseed.util'

/** One thing the install does: run a command, write a file, or download a file after checking its SHA-256. */
export type InstallStep = { run: string[]; stdin?: string } | { write: string; content: string } | { download: string; sha256: string; to: string }

const KEYRING = '/etc/apt/keyrings/zabbly.asc'

/** The steps that install Incus from its manifest on this distro. Throws for a distro the manifest doesn't cover. */
export function incusInstallSteps(
  os: OsRelease,
  manifest: PackageManifest = INCUS,
  which?: (bin: string) => string | null,
  init: InitSystem = initSystem(),
): InstallStep[] {
  const suite = manifest.apt.suites[distroKey(os)]
  if (suite) {
    const { repo, component, key, packages, pin } = manifest.apt
    return [
      { download: key.url, sha256: key.sha256, to: KEYRING },
      {
        write: '/etc/apt/sources.list.d/zabbly-incus-stable.sources',
        content: `Types: deb\nURIs: ${repo}\nSuites: ${suite}\nComponents: ${component}\nSigned-By: ${KEYRING}\n`,
      },
      // Keeps apt on the manifest's version, so an `apt upgrade` doesn't move Incus ahead of cloudhatch.
      { write: '/etc/apt/preferences.d/cloudhatch-incus', content: `Package: ${packages.join(' ')}\nPin: version ${pin}\nPin-Priority: 1001\n` },
      { run: ['apt-get', 'update'] },
      { run: ['apt-get', 'install', '-y', ...packages] },
    ]
  }
  if (os.id === 'nixos')
    throw new Error('On NixOS, add `virtualisation.incus.enable = true;` to your configuration.nix, run `nixos-rebuild switch`, then run this again.')
  const manager = packageManager(os, which)
  // The distro's own Incus, checked against the manifest's minimum once it's installed. On Debian and Ubuntu
  // only the pinned repo above; with dnf only Fedora, which packages Incus (RHEL and its clones don't).
  const packages = manager === 'dnf' ? (os.id === 'fedora' ? manifest.dnf.packages : undefined) : manager !== 'apt' && manager && INCUS_PACKAGES[manager]
  if (!packages) throw new Error(`Installing ${manifest.name} on ${distroKey(os)} is not supported yet.`)
  return [...installPackages(manager!, packages), ...startService(init, { systemd: 'incus', openrc: os.id === 'alpine' ? 'incusd' : 'incus' })]
}

/** The distros' own Incus packages, for the managers other than apt (the pinned repo) and dnf (the manifest). */
const INCUS_PACKAGES: PackageNames = {
  pacman: ['incus'],
  zypper: ['incus'],
  apk: ['incus', 'incus-client'],
  xbps: ['incus', 'incus-client'],
  emerge: ['app-containers/incus'],
}

/** The step that sets up a fresh Incus as a member of the cluster: starting it, or joining it with a token. */
export const incusInitStep = (driver: StorageDriver, member: ClusterMember): InstallStep => ({
  run: ['incus', 'admin', 'init', '--preseed'],
  stdin: JSON.stringify(preseed(driver, member)),
})

/** Downloads `url` and returns it, or throws if its SHA-256 isn't `sha256`. */
export async function fetchChecked(url: string, sha256: string) {
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Downloading ${url} failed: ${res.status}`)
  const bytes = new Uint8Array(await res.arrayBuffer())
  const actual = new Bun.CryptoHasher('sha256').update(bytes).digest('hex')
  if (actual !== sha256) throw new Error(`${url} has SHA-256 ${actual}, the manifest says ${sha256}. Not installing it.`)
  return bytes
}

/** Runs the steps in order, stopping at the first that fails. Needs root. */
export async function runSteps(steps: InstallStep[], { lockWaitMs = LOCK_WAIT_MS, retryMs = LOCK_RETRY_MS } = {}) {
  for (const step of steps) {
    if ('download' in step || 'write' in step) {
      const to = 'download' in step ? step.to : step.write
      mkdirSync(dirname(to), { recursive: true })
      writeFileSync(to, 'download' in step ? await fetchChecked(step.download, step.sha256) : step.content)
      // apt reads keyrings and sources as its _apt user, and the service's UMask=0077 would leave them root-only.
      chmodSync(to, 0o644)
      continue
    }
    for (const end = Date.now() + lockWaitMs; ; await Bun.sleep(retryMs)) {
      // The command's output stays hidden unless it fails, when it is the error's message.
      const proc = Bun.spawn(step.run, { stdin: step.stdin === undefined ? 'inherit' : new Blob([step.stdin]), stdout: 'pipe', stderr: 'pipe' })
      const [out, err] = await Promise.all([new Response(proc.stdout).text(), new Response(proc.stderr).text(), proc.exited])
      if (proc.exitCode === 0) break
      // Another package manager run holds its lock (apt's daily update on a fresh machine): wait for it.
      if (/Could not get lock|Unable to lock|waiting for (cache|another app) lock/i.test(err + out) && Date.now() < end) continue
      throw new Error(`\`${step.run.join(' ')}\` failed with exit code ${proc.exitCode}.\n${(err + out).trim().split('\n').slice(-15).join('\n')}`)
    }
  }
}

/** How long a step waits while another package manager run holds the lock, and how often it tries. */
const LOCK_WAIT_MS = 10 * 60_000
const LOCK_RETRY_MS = 5000

/** Whether dotted version `version` is `minimum` or newer: `6.0.3` is at least `6.0`, `5.21` is not. */
export function atLeast(version: string, minimum: string) {
  const a = version.split('.').map(Number)
  const b = minimum.split('.').map(Number)
  for (let i = 0; i < b.length; i++) if ((a[i] ?? 0) !== b[i]) return (a[i] ?? 0) > b[i]!
  return true
}

/** The installed `incus` client's version (`incus version` prints `Client version: 6.0.3` and the server's), or undefined. */
export async function incusVersion() {
  const proc = Bun.spawn(['incus', 'version'], { stdout: 'pipe', stderr: 'ignore' })
  const out = await new Response(proc.stdout).text()
  return out.match(/Client version:\s*(\d+(?:\.\d+)*)/)?.[1] ?? out.match(/^(\d+(?:\.\d+)*)/)?.[1]
}

/** Throws unless `version` of Incus is the manifest's minimum or newer. */
export function checkIncusVersion(version: string | undefined, manifest: PackageManifest = INCUS) {
  if (!version || !atLeast(version, manifest.minimum))
    throw new Error(
      `cloudhatch needs Incus ${manifest.minimum} or newer, and this machine has ${version ?? 'an Incus whose version it could not read'}. Upgrade Incus, or remove it so cloudhatch installs ${manifest.version}.`,
    )
}

/** Whether Incus is installed, and whether it has been set up (its default storage pool exists). */
export async function incusState() {
  if (!Bun.which('incus')) return 'missing' as const
  const proc = Bun.spawn(['incus', 'storage', 'show', 'default'], { stdout: 'ignore', stderr: 'ignore' })
  return (await proc.exited) === 0 ? ('ready' as const) : ('installed' as const)
}
