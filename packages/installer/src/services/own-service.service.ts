import '../types/text-file.type'
import { existsSync, mkdirSync, writeFileSync } from 'node:fs'
import { dirname } from 'node:path'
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

const UNITS = ['/etc/systemd/system/cloudhatch.service', '/usr/lib/systemd/system/cloudhatch.service', '/lib/systemd/system/cloudhatch.service']

/**
 * The service file `cloudhatch serve` needs here, where the deb or rpm didn't put one (a plain binary install):
 * the packaged systemd unit, or an OpenRC script. Undefined when there is one already or no init system.
 */
export function ownServiceFile(init: InitSystem, binary: string, exists: (path: string) => boolean = existsSync) {
  if (init === 'systemd' && !UNITS.some(exists)) return { path: UNITS[0]!, content: unit.replace('/usr/bin/cloudhatch', binary), mode: 0o644 }
  if (init === 'openrc' && !exists('/etc/init.d/cloudhatch')) return { path: '/etc/init.d/cloudhatch', content: openrcScript(binary), mode: 0o755 }
  return undefined
}

/** The command that starts the cloudhatch service and keeps it on at boot. */
export const startCommand = (init: InitSystem) =>
  init === 'systemd'
    ? 'systemctl enable --now cloudhatch'
    : init === 'openrc'
      ? 'rc-update add cloudhatch default && rc-service cloudhatch start'
      : 'cloudhatch serve, kept running by whatever starts your services (this machine has neither systemd nor OpenRC)'

/** Writes the service file if one is missing (as root), and returns how to start the service. */
export function installOwnService(init: InitSystem = initSystem(), binary = process.execPath) {
  const file = ownServiceFile(init, binary)
  if (file) {
    mkdirSync(dirname(file.path), { recursive: true })
    writeFileSync(file.path, file.content, { mode: file.mode })
  }
  return startCommand(init)
}
