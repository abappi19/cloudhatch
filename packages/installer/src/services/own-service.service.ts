import '../types/text-file.type'
import { chmodSync, copyFileSync, existsSync, mkdirSync, renameSync, writeFileSync } from 'node:fs'
import { basename, dirname } from 'node:path'
import unit from '../../../../packaging/systemd/cloudhatch.service' with { type: 'text' }
import { type InitSystem, initSystem } from '../utils/init-system.util'

/** The OpenRC script for `cloudhatch serve`, with the same database and settings file as the systemd unit. */
export const openrcScript = (binary: string) => `#!/sbin/openrc-run
description="cloudhatch, a self-hosted cloud"
command="${binary}"
command_args="serve"
command_background=true
pidfile="/run/cloudhatch.pid"
directory="/var/lib/cloudhatch"
output_log="/var/log/cloudhatch.log"
error_log="/var/log/cloudhatch.log"

depend() {
  need net
  after incus incusd
}

start_pre() {
  mkdir -p /var/lib/cloudhatch
  export CLOUDHATCH_DB=/var/lib/cloudhatch/cloudhatch.db
  if [ -f /etc/cloudhatch/cloudhatch.env ]; then set -a; . /etc/cloudhatch/cloudhatch.env; set +a; fi
}
`

const UNIT = '/etc/systemd/system/cloudhatch.service'
// Where the deb and rpm put theirs.
const PACKAGED_UNITS = ['/usr/lib/systemd/system/cloudhatch.service', '/lib/systemd/system/cloudhatch.service']

/** Where the service runs cloudhatch from: where it is when that's a system folder, else /usr/local/bin, where `init` copies it. */
export const stableBinary = (binary: string) => (/^\/(usr\/(local\/)?s?bin|opt)\//.test(binary) ? binary : '/usr/local/bin/cloudhatch')

/**
 * The service file `cloudhatch serve` needs here, where the deb or rpm didn't put one (a plain binary install):
 * the packaged systemd unit, or an OpenRC script. Rewritten each time, so a unit an earlier run wrote with
 * another path is corrected. Undefined when a package has one, or there is no init system.
 */
export function ownServiceFile(init: InitSystem, binary: string, exists: (path: string) => boolean = existsSync) {
  if (init === 'systemd' && !PACKAGED_UNITS.some(exists)) return { path: UNIT, content: unit.replace('/usr/bin/cloudhatch', binary), mode: 0o644 }
  if (init === 'openrc') return { path: '/etc/init.d/cloudhatch', content: openrcScript(binary), mode: 0o755 }
  return undefined
}

/** The command that starts the cloudhatch service and keeps it on at boot. */
export const startCommand = (init: InitSystem) =>
  init === 'systemd'
    ? 'systemctl enable --now cloudhatch'
    : init === 'openrc'
      ? 'rc-update add cloudhatch default && rc-service cloudhatch start'
      : 'cloudhatch serve, kept running by whatever starts your services (this machine has neither systemd nor OpenRC)'

/** This process's binary: Linux appends " (deleted)" to /proc's path when the file was replaced since it started. */
export const runningBinary = (path = process.execPath) => path.replace(/ \(deleted\)$/, '')

/**
 * Writes the service file (as root), first copying this binary to a system folder when it runs from
 * elsewhere, such as /tmp, which the unit's PrivateTmp hides. Returns how to start the service.
 */
export function installOwnService(init: InitSystem = initSystem(), binary = runningBinary()) {
  // Run from source (`bun src/main.ts`), the binary is Bun itself: nothing to copy.
  const target = basename(binary).startsWith('bun') ? binary : stableBinary(binary)
  const file = ownServiceFile(init, target)
  if (!file) return startCommand(init)
  if (target !== binary) {
    mkdirSync(dirname(target), { recursive: true })
    copyFileSync(binary, `${target}.new`) // then a rename, so a running copy is never half written
    chmodSync(`${target}.new`, 0o755)
    renameSync(`${target}.new`, target)
  }
  mkdirSync(dirname(file.path), { recursive: true })
  writeFileSync(file.path, file.content, { mode: file.mode })
  if (init === 'systemd') Bun.spawnSync(['systemctl', 'daemon-reload'])
  return startCommand(init)
}
