import { Database } from 'bun:sqlite'
import { existsSync } from 'node:fs'
import { parseArgs } from 'node:util'
import { DB_PATH } from '@cloudhatch/db/path'
import { type InstallStep, runSteps } from '@cloudhatch/installer/incus-install'
import { changedDefaults, fetchRelease, type Migration, type Release } from '@cloudhatch/installer/release'
import { version as current } from '../../package.json'
import { NODE_CONFIG } from '../consts/paths.const'
import { banner } from '../utils/screens.util'
import { endTasks, info, plan, step } from '../utils/tui.util'
import { readNodeConfig } from './config.service'

export type Method = 'deb' | 'rpm' | 'brew' | 'binary'

/** How this cloudhatch was installed, which is how it upgrades. */
export function installMethod(execPath = process.execPath, which = Bun.which): Method {
  if (execPath.includes('/Cellar/')) return 'brew'
  if (execPath === '/usr/bin/cloudhatch' && which('dpkg')) return 'deb'
  if (execPath === '/usr/bin/cloudhatch' && which('rpm')) return 'rpm'
  return 'binary'
}

/** The steps that install `release` the way this cloudhatch was installed, and restart it. */
export function upgradeSteps(
  method: Method,
  release: Release,
  { execPath = process.execPath, platform = process.platform, arch = process.arch, systemd = false } = {},
): InstallStep[] {
  const file = (name: string) => ({ download: `${release.base}/${name}`, sha256: release.sha256(name) })
  if (method === 'brew') return [{ run: ['brew', 'upgrade', 'abappi19/tap/cloudhatch'] }, { run: ['brew', 'services', 'restart', 'cloudhatch'] }]
  // The packages' postinst restarts the service.
  if (method === 'deb')
    return [
      { ...file(`cloudhatch-linux-${arch}.deb`), to: '/tmp/cloudhatch-upgrade.deb' },
      { run: ['apt-get', 'install', '-y', '/tmp/cloudhatch-upgrade.deb'] },
    ]
  if (method === 'rpm')
    return [{ ...file(`cloudhatch-linux-${arch}.rpm`), to: '/tmp/cloudhatch-upgrade.rpm' }, { run: ['dnf', 'install', '-y', '/tmp/cloudhatch-upgrade.rpm'] }]
  // The new binary goes beside the old one, then takes its place in one rename.
  return [
    { ...file(`cloudhatch-${platform}-${arch}`), to: `${execPath}.new` },
    { run: ['chmod', '755', `${execPath}.new`] },
    { run: ['mv', `${execPath}.new`, execPath] },
    ...(systemd ? [{ run: ['systemctl', 'restart', 'cloudhatch'] }] : []),
  ]
}

const newer = (a: string, b: string) => {
  const [x, y] = [a, b].map((v) => v.split('.').map(Number))
  for (let i = 0; i < 3; i++) if ((x![i] ?? 0) !== (y![i] ?? 0)) return (x![i] ?? 0) > (y![i] ?? 0)
  return false
}

/** The release's migrations this machine's database doesn't have yet (none on a node without one). */
export function pendingMigrations(migrations: Migration[], dbPath = DB_PATH) {
  if (!existsSync(dbPath)) return []
  const db = new Database(dbPath, { readonly: true })
  try {
    const row = db.query('SELECT max(created_at) AS last FROM __drizzle_migrations').get() as { last: number | null } | null
    return migrations.filter((m) => m.when > (row?.last ?? 0))
  } catch {
    return migrations
  } finally {
    db.close()
  }
}

/**
 * `cloudhatch upgrade [--to <version>] [--yes]`: fetches the signed release, shows what changes (the
 * versions, the migrations the database will run, and the release notes' changed defaults), then upgrades
 * the way cloudhatch was installed and restarts it. A joined node waits until its control plane runs the
 * new version, so the control plane goes first and nodes follow one at a time. Returns the exit code.
 */
export async function runUpgrade(argv: string[], { prompt = ask, out = info, fetch: get = fetchRelease, run = runSteps, method = installMethod() } = {}) {
  const { values } = parseArgs({ args: argv, allowPositionals: true, options: { to: { type: 'string' }, yes: { type: 'boolean', short: 'y' } } })
  banner(current)
  const release = await get(values.to)
  if (release.version === current || (!values.to && !newer(release.version, current))) {
    out(`cloudhatch ${current} is up to date.`)
    return 0
  }
  if (existsSync(NODE_CONFIG)) {
    const { url } = readNodeConfig(NODE_CONFIG)
    const plane = await fetch(`${url}/v1/version`)
      .then((res) => (res.ok ? (res.json() as Promise<{ version: string }>) : undefined))
      .catch(() => undefined)
    if (!plane) out(`Couldn't ask the control plane at ${url} for its version. Upgrade it before its nodes, then the nodes one at a time.`)
    else if (plane.version !== release.version) {
      out(`The control plane at ${url} runs ${plane.version}. Upgrade it to ${release.version} first, then the nodes one at a time.`)
      return 1
    }
  }
  const migrations = pendingMigrations(release.migrations)
  out(`cloudhatch ${current} → ${release.version}`)
  out(
    migrations.length
      ? `\nThe database will run ${migrations.length} migration(s):\n${migrations.map((m) => `  ${m.tag}`).join('\n')}`
      : '\nNo database migrations.',
  )
  out(`\nChanged defaults:\n${changedDefaults(release.notes) || 'None listed.'}`)
  if (!values.yes && !(await prompt(`\nUpgrade to ${release.version}? [y/N] `))) return 1
  if (method !== 'brew' && process.getuid?.() !== 0) throw new Error('Upgrading needs root: run it with sudo.')
  const systemd = method === 'binary' && process.platform === 'linux' && Bun.spawnSync(['systemctl', 'is-active', '--quiet', 'cloudhatch']).exitCode === 0
  plan([`Install cloudhatch ${release.version}`])
  await step(`Install cloudhatch ${release.version}`, () => run(upgradeSteps(method, release, { systemd })), 'Run the upgrade again once the cause is fixed.')
  endTasks()
  out(method === 'binary' && !systemd ? `Installed ${release.version}. Restart cloudhatch to run it.` : `Upgraded to ${release.version}.`)
  return 0
}

async function ask(question: string) {
  process.stdout.write(question)
  for await (const line of console) return /^y(es)?$/i.test(line.trim())
  return false
}
